// 이야기 구조 지표 (Stein & Glenn, 1979의 이야기 문법을 유아 그림책에 맞게 6요소로 정리).
// AI가 아이 대답을 요소별로 분류하되, 근거로 든 문장이 아이의 실제 대답과 글자 그대로 같을 때만 인정한다.
// 이 파일은 순수 함수만 둔다 (테스트용). AI 호출과 저장은 story-grammar-store.ts.

export const STORY_GRAMMAR_VERSION = "story-grammar@2";

export const STORY_ELEMENTS = [
  { key: "character", label: "인물", desc: "누가 나오는지 (사람, 동물, 사물 주인공)" },
  { key: "setting", label: "배경", desc: "어디서, 언제인지" },
  { key: "initiating", label: "사건", desc: "어떤 일이나 문제가 생겼는지" },
  { key: "internal", label: "감정·생각", desc: "인물이 어떤 기분이었는지, 무엇을 원하거나 생각했는지" },
  { key: "attempt", label: "행동", desc: "인물이 일을 해결하거나 원하는 것을 하려고 무엇을 했는지" },
  { key: "consequence", label: "결과", desc: "그래서 어떻게 되었는지, 이야기가 어떻게 끝났는지" },
] as const;

export type StoryElementKey = (typeof STORY_ELEMENTS)[number]["key"];

// 요소마다 근거가 된 아이 대답. 근거가 없으면 빈 배열
export type StoryGrammar = Record<StoryElementKey, string[]>;

export type StoredStoryGrammar = { version: string; at: string; provider: string; found: StoryGrammar };

export type StoryUtterance = { question: string; answer: string };

const KEYS = STORY_ELEMENTS.map((e) => e.key) as StoryElementKey[];

export const STORY_GRAMMAR_SCHEMA = {
  type: "object",
  properties: {
    elements: {
      type: "array",
      items: {
        type: "object",
        properties: {
          element: { type: "string", enum: KEYS },
          quotes: { type: "array", items: { type: "string" } },
        },
        required: ["element", "quotes"],
      },
    },
  },
  required: ["elements"],
};

export const STORY_GRAMMAR_SYSTEM = `너는 유아 언어 발달 연구를 돕는 이야기 구조 분류자야.
아이(만 4~5세)가 AI 캐릭터의 질문에 대답하며 만든 이야기를 이야기 문법(Stein & Glenn) 요소로 분류해.
요소:
${STORY_ELEMENTS.map((e) => `- ${e.key} (${e.label}): ${e.desc}`).join("\n")}
규칙:
- 아이의 대답에 그 요소가 실제로 담겨 있을 때만 넣어. 질문에만 있고 아이 대답에 없으면 넣지 마.
- 짧은 대답도 질문과 함께 보면 요소가 될 수 있어 (예: "어떤 기분이었어?" → "좋아" 는 internal).
- quotes에는 [아이 대답]의 문장을 한 글자도 바꾸지 말고 그대로 1~2개 넣어.
- 요소가 없으면 그 요소는 빼.`;

export function buildStoryGrammarPrompt(utterances: StoryUtterance[]): string {
  const lines = utterances.map((u, i) => `${i + 1}. 질문: ${u.question}\n   [아이 대답] ${u.answer.trim()}`);
  return `[대화]\n${lines.join("\n")}\n\n[할 일] 아이 대답에 나온 이야기 요소를 분류해.`;
}

export function emptyStoryGrammar(): StoryGrammar {
  return { character: [], setting: [], initiating: [], internal: [], attempt: [], consequence: [] };
}

// AI 응답에서 아이가 실제로 한 말과 똑같은 인용만 남긴다
export function verifyStoryGrammar(raw: unknown, utterances: StoryUtterance[]): StoryGrammar {
  const said = new Set(utterances.map((u) => u.answer.trim()).filter(Boolean));
  const found = emptyStoryGrammar();
  const elements = (raw as { elements?: unknown })?.elements;
  if (!Array.isArray(elements)) return found;
  for (const item of elements) {
    const key = (item as { element?: unknown })?.element;
    const quotes = (item as { quotes?: unknown })?.quotes;
    if (typeof key !== "string" || !KEYS.includes(key as StoryElementKey) || !Array.isArray(quotes)) continue;
    for (const q of quotes) {
      if (typeof q !== "string") continue;
      const quote = q.trim();
      const list = found[key as StoryElementKey];
      if (said.has(quote) && !list.includes(quote) && list.length < 2) list.push(quote);
    }
  }
  return found;
}

export function storyScore(found: StoryGrammar): number {
  return KEYS.filter((k) => found[k].length > 0).length;
}
