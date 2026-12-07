import type { SessionLog, TurnLog } from "@/lib/story/session-log";
import type { ScaffoldStage } from "@/lib/story/types";
import { MIN_STT_CONFIDENCE, NDW_WINDOW_EOJEOL, RELIABLE_UTTERANCES } from "./metrics";
import { storyScore, type StoryGrammar } from "./story-grammar";

// 보호자·선생님 화면의 숫자. 지표의 정의와 근거 문헌은 metrics.ts와 docs/measurement.md.
// 형태소 분석(ANL-01)이 아직 없어서 길이·어휘 지표는 어절(띄어쓰기 단위)로 센다.
// 진단이 아니라 같은 아이의 변화를 보는 관찰 자료이며, 화면에서도 그렇게 표시한다.

export { MIN_STT_CONFIDENCE, NDW_WINDOW_EOJEOL, RELIABLE_UTTERANCES };

export type ReportBook = {
  id: string;
  title: string;
  createdAt: string;
  child?: string | null;
  log: SessionLog;
  storyGrammar?: StoryGrammar | null; // 이야기 구조 분석 결과 (아직 분석 전이면 없음)
};

export type Utterance = {
  question: string;
  answer: string;
  via: TurnLog["via"];
  stage: ScaffoldStage | null;
  confidence: number | null;
  // 지표 계산에 넣었는지. 빠진 이유가 있으면 적는다
  counted: boolean;
  excluded?: "대답 없음" | "카드 선택" | "인식 불확실";
};

export type BookReport = {
  id: string;
  title: string;
  createdAt: string;
  utterances: number; // 지표에 넣은 발화 수
  eojeol: number;
  avgEojeol: number | null; // MLU-어절
  differentWords: number; // 이 그림책에서 쓴 서로 다른 어절 수 (표본 크기가 달라 그림책끼리 비교하지 않는다)
  newWords: string[]; // 앞 그림책들에서는 쓰지 않았던 어절
  noAnswer: number;
  stages: Record<ScaffoldStage, number>; // 어떤 도움 단계의 질문에 대답했는지
  independence: number | null; // 혼자 답한 비율 (0~1)
  story: { found: StoryGrammar; score: number } | null; // 이야기 구조 (0~6)
  transcript: Utterance[];
  drawing: string | null; // 그림 인식 요약
  talkOnly: boolean; // 그림 없이 말로만 만든 그림책
};

// 어휘 다양도 구간: 아이 대답을 순서대로 이어 NDW_WINDOW_EOJEOL 어절씩 자른 것
export type VocabularyWindow = { index: number; ndw: number; endBookId: string; endBookTitle: string; endDate: string };

export type ChildReport = {
  child: string | null;
  books: BookReport[]; // 오래된 것부터
  vocabulary: { windows: VocabularyWindow[]; leftover: number }; // leftover: 다음 구간에 모인 어절 수
  totals: {
    books: number;
    utterances: number;
    eojeol: number;
    avgEojeol: number | null;
    differentWords: number; // 누적 서로 다른 어절 수
    noAnswerRate: number | null; // 질문 중 대답이 없던 비율
    excluded: number;
    stages: Record<ScaffoldStage, number>;
    independence: number | null;
    reliable: boolean;
  };
  frequentWords: { word: string; count: number }[];
  topics: { word: string; count: number }[]; // 그림·이야기에 자주 나온 소재
};

// 이야기 내용과 상관없는 말버릇·대답은 자주 쓴 낱말에서 뺀다
const STOPWORDS = new Set(["응", "어", "음", "네", "아니", "아니야", "몰라", "그리고", "그래서", "그런데", "근데", "그냥", "이제", "막", "또", "진짜", "좀", "그거", "이거", "저거", "있어", "했어", "해", "돼", "끝"]);

export function words(text: string): string[] {
  return text
    .replace(/[.,!?~…"'“”‘’()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function classifyTurn(t: TurnLog): Utterance {
  const base = { question: t.question, answer: t.answer, via: t.via, stage: t.stage, confidence: t.stt?.confidence ?? null };
  if (!t.answer.trim()) return { ...base, counted: false, excluded: "대답 없음" };
  // 그림 카드를 누른 대답은 아이가 직접 만든 문장이 아니다
  if (t.via === "choice") return { ...base, counted: false, excluded: "카드 선택" };
  if (t.stt?.confidence != null && t.stt.confidence < MIN_STT_CONFIDENCE) return { ...base, counted: false, excluded: "인식 불확실" };
  return { ...base, counted: true };
}

const emptyStages = (): Record<ScaffoldStage, number> => ({ open: 0, narrowed: 0, choice: 0 });

// 혼자 답한 비율: 열린 질문에 한 대답 ÷ 단계가 있는 질문에 한 대답 전체
export function independence(stages: Record<ScaffoldStage, number>): number | null {
  const total = stages.open + stages.narrowed + stages.choice;
  return total ? stages.open / total : null;
}

export function buildChildReport(child: string | null, input: ReportBook[]): ChildReport {
  const sorted = [...input].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const seen = new Set<string>();
  const allWords = new Map<string, number>();
  const topics = new Map<string, number>();
  const totalStages = emptyStages();
  const windows: VocabularyWindow[] = [];
  let windowWords: string[] = [];
  let questions = 0;
  let noAnswerTotal = 0;
  let excluded = 0;

  const books: BookReport[] = sorted.map((book) => {
    const transcript = book.log.turns.map(classifyTurn);
    const counted = transcript.filter((u) => u.counted);
    const bookWords = counted.flatMap((u) => words(u.answer));
    const different = new Set(bookWords);
    const newWords = [...different].filter((w) => !seen.has(w));
    // 첫 그림책의 낱말은 모두 "새 낱말"이라 의미가 없으므로 두 번째 그림책부터 보여 준다
    const shownNew = seen.size ? newWords : [];
    different.forEach((w) => seen.add(w));
    bookWords.forEach((w) => allWords.set(w, (allWords.get(w) ?? 0) + 1));
    book.log.drawing?.elements.forEach((e) => topics.set(e, (topics.get(e) ?? 0) + 1));

    // 같은 크기의 구간이 찰 때마다 어휘 다양도를 하나 센다
    for (const w of bookWords) {
      windowWords.push(w);
      if (windowWords.length === NDW_WINDOW_EOJEOL) {
        windows.push({ index: windows.length + 1, ndw: new Set(windowWords).size, endBookId: book.id, endBookTitle: book.title, endDate: book.createdAt });
        windowWords = [];
      }
    }

    const stages = emptyStages();
    for (const t of book.log.turns) {
      if (t.stage && t.answer.trim()) {
        stages[t.stage]++;
        totalStages[t.stage]++;
      }
    }
    const noAnswer = transcript.filter((u) => u.excluded === "대답 없음").length;
    questions += transcript.length;
    noAnswerTotal += noAnswer;
    excluded += transcript.filter((u) => !u.counted && u.excluded !== "대답 없음").length;

    return {
      id: book.id,
      title: book.title,
      createdAt: book.createdAt,
      utterances: counted.length,
      eojeol: bookWords.length,
      avgEojeol: counted.length ? round1(bookWords.length / counted.length) : null,
      differentWords: different.size,
      newWords: shownNew,
      noAnswer,
      stages,
      independence: independence(stages),
      story: book.storyGrammar ? { found: book.storyGrammar, score: storyScore(book.storyGrammar) } : null,
      transcript,
      drawing: book.log.drawing?.summary ?? null,
      talkOnly: !!book.log.talkOnly,
    };
  });

  const utterances = books.reduce((n, b) => n + b.utterances, 0);
  const eojeol = books.reduce((n, b) => n + b.eojeol, 0);
  const frequentWords = [...allWords]
    .filter(([w]) => !STOPWORDS.has(w))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([word, count]) => ({ word, count }));

  return {
    child,
    books,
    vocabulary: { windows, leftover: windowWords.length },
    totals: {
      books: books.length,
      utterances,
      eojeol,
      avgEojeol: utterances ? round1(eojeol / utterances) : null,
      differentWords: seen.size,
      noAnswerRate: questions ? noAnswerTotal / questions : null,
      excluded,
      stages: totalStages,
      independence: independence(totalStages),
      reliable: utterances >= RELIABLE_UTTERANCES,
    },
    frequentWords,
    topics: [...topics].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([word, count]) => ({ word, count })),
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
