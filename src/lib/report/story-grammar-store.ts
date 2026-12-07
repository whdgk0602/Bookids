import "server-only";

import { generateTurnJson, turnLlmConfigured } from "@/lib/ai/llm";
import { getBookAnalysis, saveBookAnalysis, type StoredBook } from "@/lib/storage/books";
import { classifyAnswer } from "@/lib/story/scaffold";
import { classifyTurn } from "./child-report";
import {
  buildStoryGrammarPrompt,
  STORY_GRAMMAR_SCHEMA,
  STORY_GRAMMAR_SYSTEM,
  STORY_GRAMMAR_VERSION,
  verifyStoryGrammar,
  type StoredStoryGrammar,
} from "./story-grammar";

// 이야기 구조 분석은 그림책 한 권에 AI를 한 번 부른다. 결과를 analysis.json에 저장해 두고
// 분석 방식(버전)이 바뀌었을 때만 다시 계산한다. 무료 등급 한도 때문에 한 번에 새로 분석하는 권수를 제한한다.
const MAX_NEW_PER_REQUEST = 6;
const CONCURRENCY = 2;

export async function ensureStoryGrammar(books: StoredBook[]): Promise<{ byId: Map<string, StoredStoryGrammar>; pending: number; unavailable: boolean }> {
  const byId = new Map<string, StoredStoryGrammar>();
  const analyses = await Promise.all(books.map(async (b) => [b, await getBookAnalysis(b.id)] as const));
  const todo: StoredBook[] = [];
  for (const [book, analysis] of analyses) {
    const sg = analysis.storyGrammar;
    if (sg && sg.version === STORY_GRAMMAR_VERSION) byId.set(book.id, sg);
    else todo.push(book);
  }

  if (!todo.length) return { byId, pending: 0, unavailable: false };
  if (!turnLlmConfigured()) return { byId, pending: todo.length, unavailable: true };

  // 최근 그림책부터 분석한다
  const batch = [...todo].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, MAX_NEW_PER_REQUEST);
  let next = 0;
  async function worker() {
    while (next < batch.length) {
      const book = batch[next++];
      const result = await analyze(book);
      if (result) byId.set(book.id, result);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return { byId, pending: todo.length - batch.filter((b) => byId.has(b.id)).length, unavailable: false };
}

async function analyze(book: StoredBook): Promise<StoredStoryGrammar | null> {
  // 아이가 직접 한 말만 분석한다 (카드 선택, 인식 불확실, 대답 없음은 뺀다).
  // "몰라", "끝" 같은 대답은 이야기 내용이 아니므로 뺀다 ("끝"이 결과 요소로 잘못 잡힌 적이 있음)
  const utterances = book.log.turns
    .map(classifyTurn)
    .filter((u) => u.counted && classifyAnswer(u.answer) !== "weak" && classifyAnswer(u.answer) !== "end")
    .map((u) => ({ question: u.question, answer: u.answer }));

  try {
    let result: StoredStoryGrammar;
    if (!utterances.length) {
      result = { version: STORY_GRAMMAR_VERSION, at: new Date().toISOString(), provider: "none", found: verifyStoryGrammar(null, []) };
    } else {
      const { data, provider } = await generateTurnJson<unknown>({
        system: STORY_GRAMMAR_SYSTEM,
        prompt: buildStoryGrammarPrompt(utterances),
        schema: STORY_GRAMMAR_SCHEMA,
        temperature: 0.1,
      });
      result = { version: STORY_GRAMMAR_VERSION, at: new Date().toISOString(), provider, found: verifyStoryGrammar(data, utterances) };
    }
    const analysis = await getBookAnalysis(book.id);
    await saveBookAnalysis(book.id, { ...analysis, storyGrammar: result });
    return result;
  } catch (error) {
    console.error("[story-grammar]", book.id, error instanceof Error ? error.message : error);
    return null;
  }
}
