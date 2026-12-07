// 보호자·선생님 화면에 보이는 지표의 정의와 근거.
// 화면의 "측정 근거" 펼치기와 docs/measurement.md가 같은 내용을 말해야 한다. 계산 방식을 바꾸면 버전을 올린다.

export const METRICS_VERSION = "2026.12-1";

// 누적 발화가 이보다 적으면 "참고치". 국내 연구에서 어절 단위 MLU는 50발화 표본이면 신뢰도가 확보된다
export const RELIABLE_UTTERANCES = 50;
// 음성인식 신뢰도가 이보다 낮은 발화는 지표에서 뺀다 (잘못 들은 말이 아이의 말로 계산되지 않게)
export const MIN_STT_CONFIDENCE = 0.5;
// 어휘 다양도는 표본 크기에 따라 달라지므로 같은 크기(어절 수)의 구간끼리만 비교한다
export const NDW_WINDOW_EOJEOL = 50;

export type MetricId = "mlu" | "ndw" | "story" | "independence";

export type Metric = {
  id: MetricId;
  name: string;
  short: string; // 화면 한 줄 설명
  definition: string;
  formula: string;
  basis: string[]; // 근거 문헌
  caution: string; // 해석할 때 주의할 점
};

export const METRICS: Record<MetricId, Metric> = {
  mlu: {
    id: "mlu",
    name: "평균 발화 길이 (MLU-어절)",
    short: "대답 한 번에 말한 어절 수의 평균",
    definition: "아이가 문장을 얼마나 길게 만들어 말하는지 봅니다. 자발화 분석에서 가장 널리 쓰는 언어 발달 지표입니다.",
    formula: "지표에 넣은 대답의 어절(띄어쓰기 단위) 수 합 ÷ 대답 수",
    basis: [
      "Brown, R. (1973). A First Language: The Early Stages. Harvard University Press. (MLU와 언어 발달 단계)",
      "김영태 (1997). 한국 2~4세 아동의 발화길이에 관한 기초연구. 언어청각장애연구, 2. (한국어 어절·형태소 단위 MLU)",
    ],
    caution: `한국어 MLU는 형태소·낱말·어절 단위가 있으며, 여기서는 어절 단위를 씁니다. 대답 ${RELIABLE_UTTERANCES}개 미만은 참고치입니다. 질문에 대한 대답이라 자유 놀이 대화보다 짧을 수 있어, 또래 규준이 아니라 같은 아이의 변화를 봅니다.`,
  },
  ndw: {
    id: "ndw",
    name: `어휘 다양도 (NDW-${NDW_WINDOW_EOJEOL})`,
    short: `어절 ${NDW_WINDOW_EOJEOL}개 안에서 서로 다른 어절의 수`,
    definition: "아이가 같은 말을 반복하는지, 여러 낱말을 쓰는지 봅니다. 말을 많이 하면 저절로 커지지 않도록 같은 크기의 표본에서 셉니다.",
    formula: `아이의 대답을 순서대로 이어 ${NDW_WINDOW_EOJEOL}어절씩 자른 구간마다 서로 다른 어절의 수`,
    basis: [
      "Templin, M. C. (1957). Certain Language Skills in Children. University of Minnesota Press. (어휘 다양도의 시작, 표본 크기 통제)",
      "Watkins, R. V., Kelly, D. J., Harbers, H. M., & Hollis, W. (1995). Measuring children's lexical diversity. Journal of Speech and Hearing Research, 38. (고정 크기 표본의 NDW)",
    ],
    caution: `원래는 형태소 분석으로 낱말 뿌리를 세지만, 지금은 어절 단위라 "곰이"와 "곰을"을 다른 말로 셉니다. 어절 ${NDW_WINDOW_EOJEOL}개가 모일 때마다 구간이 하나 생깁니다.`,
  },
  story: {
    id: "story",
    name: "이야기 구조 (Story Grammar)",
    short: "그림책 한 권에서 아이 말에 나온 이야기 요소 수 (0~6)",
    definition: "아이가 인물·배경·사건·감정·행동·결과를 갖춘 이야기를 만드는지 봅니다. 그림책 만들기가 그대로 이야기 산출 과제가 됩니다.",
    formula: "6개 요소 중 아이의 실제 대답에서 근거 문장이 확인된 요소의 수. AI가 분류하고, 근거로 든 문장이 아이의 대답과 글자 그대로 같을 때만 인정",
    basis: [
      "Stein, N. L., & Glenn, C. G. (1979). An analysis of story comprehension in elementary school children. In R. Freedle (Ed.), New Directions in Discourse Processing (Vol. 2). Ablex. (이야기 문법)",
      "Petersen, D. B., Gillam, S. L., & Gillam, R. B. (2008). Emerging procedures in narrative assessment: The Index of Narrative Complexity. Topics in Language Disorders, 28(2), 115–130. (이야기 요소 채점, 진전 관찰 도구)",
    ],
    caution: "토리의 질문을 받아 함께 만든 이야기라 혼자 지어낸 이야기보다 요소가 많이 나올 수 있습니다. AI 분류는 교사가 근거 문장을 보고 확인해야 합니다.",
  },
  independence: {
    id: "independence",
    name: "혼자 답한 비율 (도움 수준)",
    short: "도움 없이 열린 질문에 대답한 비율",
    definition: "토리는 아이가 대답을 어려워하면 질문을 좁히고, 그래도 어려우면 보기를 줍니다. 필요한 도움이 줄어드는 것을 발달로 봅니다.",
    formula: "열린 질문에 한 대답 ÷ (열린 질문 + 좁힌 질문 + 보기 질문에 한 대답). 첫 질문은 뺌",
    basis: [
      "Wood, D., Bruner, J. S., & Ross, G. (1976). The role of tutoring in problem solving. Journal of Child Psychology and Psychiatry, 17, 89–100. (비계)",
      "Vygotsky, L. S. (1978). Mind in Society. Harvard University Press. (근접발달영역)",
      "Lidz, C. S. (1991). Practitioner's Guide to Dynamic Assessment. Guilford Press. (도움의 양으로 보는 역동적 평가)",
    ],
    caution: "질문 단계를 정하는 규칙(연속 무응답 2번이면 한 단계 쉽게, 5어절 이상이면 한 단계 열기)이 바뀌면 이전 기록과 비교할 수 없습니다.",
  },
};

// 토리의 질문 설계 자체의 근거 (지표는 아니지만 화면과 문서에 함께 적는다)
export const QUESTION_DESIGN_BASIS =
  "Whitehurst, G. J., et al. (1988). Accelerating language development through picture book reading. Developmental Psychology, 24(4), 552–559. (대화식 읽기: 열린 질문, 아이 말 되받기·확장)";
