import { describe, expect, it } from "vitest";
import { buildStoryGrammarPrompt, storyScore, verifyStoryGrammar } from "./story-grammar";

const said = [
  { question: "누가 나왔어?", answer: "토끼랑 곰" },
  { question: "어떤 기분이었어?", answer: "슬펐어" },
  { question: "그래서 어떻게 됐어?", answer: "같이 꿀을 찾았어" },
];

describe("verifyStoryGrammar", () => {
  it("아이가 실제로 한 말과 똑같은 인용만 근거로 인정한다", () => {
    const found = verifyStoryGrammar(
      {
        elements: [
          { element: "character", quotes: ["토끼랑 곰"] },
          { element: "internal", quotes: ["너무 슬펐어"] }, // 아이가 하지 않은 말
          { element: "attempt", quotes: [" 같이 꿀을 찾았어 "] },
          { element: "setting", quotes: [] },
          { element: "magic", quotes: ["토끼랑 곰"] }, // 없는 요소
        ],
      },
      said,
    );
    expect(found.character).toEqual(["토끼랑 곰"]);
    expect(found.internal).toEqual([]);
    expect(found.attempt).toEqual(["같이 꿀을 찾았어"]);
    expect(storyScore(found)).toBe(2);
  });

  it("형식이 틀린 응답은 요소 없음", () => {
    expect(storyScore(verifyStoryGrammar("oops", said))).toBe(0);
    expect(storyScore(verifyStoryGrammar({ elements: [{ element: "character", quotes: "토끼랑 곰" }] }, said))).toBe(0);
  });

  it("인용은 요소마다 2개까지, 중복 없이", () => {
    const found = verifyStoryGrammar({ elements: [{ element: "character", quotes: ["토끼랑 곰", "토끼랑 곰", "슬펐어", "같이 꿀을 찾았어"] }] }, said);
    expect(found.character).toEqual(["토끼랑 곰", "슬펐어"]);
  });
});

describe("buildStoryGrammarPrompt", () => {
  it("질문과 아이 대답을 함께 넘긴다", () => {
    const prompt = buildStoryGrammarPrompt(said);
    expect(prompt).toContain("질문: 어떤 기분이었어?");
    expect(prompt).toContain("[아이 대답] 슬펐어");
  });
});
