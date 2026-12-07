import { describe, expect, it } from "vitest";
import { newSessionLog, type TurnLog } from "@/lib/story/session-log";
import { buildChildReport, words, type ReportBook } from "./child-report";

function turn(answer: string, extra: Partial<TurnLog> = {}): TurnLog {
  return {
    at: "2026-11-08T00:00:00Z",
    question: "무슨 일이 있었어?",
    type: "사건",
    stage: "open",
    answer,
    via: "voice",
    stt: { confidence: 0.9, ms: 500 },
    turnMs: 1000,
    echoMs: 1500,
    usage: null,
    echo: "",
    madePage: !!answer,
    ...extra,
  };
}

function book(id: string, createdAt: string, turns: TurnLog[]): ReportBook {
  return { id, title: id, createdAt, log: { ...newSessionLog(), turns } };
}

describe("words", () => {
  it("문장부호를 떼고 띄어쓰기로 나눈다", () => {
    expect(words("곰을 만났어! 정말…")).toEqual(["곰을", "만났어", "정말"]);
  });
});

describe("buildChildReport", () => {
  it("대답 없음, 카드 선택, 인식 불확실은 지표에서 뺀다", () => {
    const r = buildChildReport("하늘", [
      book("a", "2026-11-01", [
        turn("토끼가 곰을 만났어"),
        turn(""),
        turn("기뻤어", { via: "choice", stt: null }),
        turn("뭐라고", { stt: { confidence: 0.2, ms: 500 } }),
      ]),
    ]);
    expect(r.totals.utterances).toBe(1);
    expect(r.totals.eojeol).toBe(3);
    expect(r.totals.avgEojeol).toBe(3);
    expect(r.totals.excluded).toBe(2);
    expect(r.totals.noAnswerRate).toBe(0.25);
    expect(r.books[0].transcript.map((u) => u.excluded)).toEqual([undefined, "대답 없음", "카드 선택", "인식 불확실"]);
  });

  it("새 낱말은 두 번째 그림책부터, 앞에서 안 쓴 것만", () => {
    const r = buildChildReport("하늘", [
      book("b", "2026-11-02", [turn("곰이 꿀을 먹었어")]),
      book("a", "2026-11-01", [turn("곰이 숲에 갔어")]),
    ]);
    expect(r.books.map((b) => b.id)).toEqual(["a", "b"]);
    expect(r.books[0].newWords).toEqual([]);
    expect(r.books[1].newWords).toEqual(["꿀을", "먹었어"]);
    expect(r.totals.differentWords).toBe(5);
  });

  it("발화가 적으면 참고치", () => {
    const r = buildChildReport(null, [book("a", "2026-11-01", [turn("곰")])]);
    expect(r.totals.reliable).toBe(false);
  });

  it("도움 단계별로 대답한 횟수를 센다", () => {
    const r = buildChildReport(null, [
      book("a", "2026-11-01", [turn("곰", { stage: null }), turn("숲", { stage: "narrowed" }), turn("기뻐", { stage: "choice", via: "choice" })]),
    ]);
    expect(r.totals.stages).toEqual({ open: 0, narrowed: 1, choice: 1 });
  });

  it("자주 쓴 낱말에서 말버릇은 뺀다", () => {
    const r = buildChildReport(null, [book("a", "2026-11-01", [turn("응 곰"), turn("응 곰 그리고")])]);
    expect(r.frequentWords).toEqual([{ word: "곰", count: 2 }]);
  });

  it("혼자 답한 비율 = 열린 질문 대답 ÷ 단계 있는 질문 대답", () => {
    const r = buildChildReport(null, [
      book("a", "2026-11-01", [turn("곰", { stage: null }), turn("숲", { stage: "open" }), turn("꿀", { stage: "open" }), turn("기뻐", { stage: "narrowed" }), turn("", { stage: "choice" })]),
    ]);
    expect(r.books[0].independence).toBeCloseTo(2 / 3);
    expect(r.totals.independence).toBeCloseTo(2 / 3);
  });

  it("어휘 다양도는 같은 크기(50어절) 구간이 찰 때마다 하나씩 센다", () => {
    const ten = "곰 토끼 숲 꿀 곰 토끼 숲 꿀 곰 토끼"; // 10어절, 서로 다른 말 4개
    const r = buildChildReport(null, [
      book("a", "2026-11-01", [turn(ten), turn(ten), turn(ten)]),
      book("b", "2026-11-02", [turn(ten), turn(ten), turn("하늘 바다 별")]),
    ]);
    expect(r.vocabulary.windows).toHaveLength(1);
    expect(r.vocabulary.windows[0]).toMatchObject({ index: 1, ndw: 4, endBookId: "b" });
    expect(r.vocabulary.leftover).toBe(3);
  });

  it("이야기 구조 분석 결과가 있으면 요소 수를 점수로", () => {
    const found = { character: ["곰"], setting: [], initiating: ["꿀이 없어졌어"], internal: [], attempt: [], consequence: [] };
    const r = buildChildReport(null, [{ ...book("a", "2026-11-01", [turn("곰")]), storyGrammar: found }, book("b", "2026-11-02", [turn("곰")])]);
    expect(r.books[0].story?.score).toBe(2);
    expect(r.books[1].story).toBeNull();
  });
});
