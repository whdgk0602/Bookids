import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { buildChildReport, MIN_STT_CONFIDENCE, NDW_WINDOW_EOJEOL, RELIABLE_UTTERANCES, type BookReport, type ChildReport } from "@/lib/report/child-report";
import { METRICS, METRICS_VERSION, QUESTION_DESIGN_BASIS, type MetricId } from "@/lib/report/metrics";
import { STORY_ELEMENTS } from "@/lib/report/story-grammar";
import { ensureStoryGrammar } from "@/lib/report/story-grammar-store";
import { listBooks } from "@/lib/storage/books";
import type { ScaffoldStage } from "@/lib/story/types";
import ObservationDraft from "./observation-draft";
import TrendChart, { type TrendPoint } from "./trend-chart";

// 보호자·선생님 화면 (DSH-01, DSH-03, OBS-01의 프로토타입판).
// ⚠️ 프로토타입: 로그인이 없어 주소를 아는 누구나 볼 수 있다. 실제 아이 데이터를 넣지 않는다.
export const metadata: Metadata = {
  title: "보호자·선생님 · Bookids",
  robots: { index: false, follow: false },
};

const NO_NAME = "__none";

export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 font-sans select-text sm:p-6">
      <header className="flex flex-wrap items-center gap-3">
        <Link href="/" className="rounded-full bg-white px-4 py-2 text-zinc-600 shadow-sm">
          🏠 처음으로
        </Link>
        <h1 className="text-3xl font-bold">👩‍🏫 보호자·선생님 화면</h1>
      </header>
      <Suspense fallback={<p className="text-zinc-500">기록을 모으는 중…</p>}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
      <p className="text-sm text-zinc-400">
        프로토타입이라 로그인이 없어요. 지표는 진단이 아니라 같은 아이의 변화를 보는 관찰 자료입니다. 지표 정의 버전 {METRICS_VERSION}. 형태소 분석, 전사본
        수정은 다음 단계에서 만듭니다.
      </p>
    </main>
  );
}

async function Dashboard({ searchParams }: Pick<PageProps<"/dashboard">, "searchParams">) {
  // 저장소(Blob)를 읽을 때 현재 시각을 쓰므로 빌드 때가 아니라 요청마다 그린다
  await connection();
  const params = await searchParams;
  const books = await listBooks();
  const names = [...new Set(books.map((b) => b.child ?? NO_NAME))].sort((a, b) => (a === NO_NAME ? 1 : b === NO_NAME ? -1 : a.localeCompare(b, "ko")));
  if (!names.length) return <p className="text-xl text-zinc-500">아직 저장된 그림책이 없어요. 아이와 그림책을 한 권 만들어 보세요.</p>;

  const asked = typeof params.child === "string" ? params.child : null;
  const selected = asked && names.includes(asked) ? asked : names[0];
  const child = selected === NO_NAME ? null : selected;
  const mine = books.filter((b) => (b.child ?? NO_NAME) === selected && Array.isArray(b.log?.turns));
  const story = await ensureStoryGrammar(mine);
  const report = buildChildReport(
    child,
    mine.map((b) => ({
      ...b,
      storyGrammar: story.byId.get(b.id)?.found ?? null,
    })),
  );

  return (
    <>
      <nav className="flex flex-wrap gap-2" aria-label="아이 고르기">
        {names.map((n) => (
          <Link
            key={n}
            href={`/dashboard?child=${encodeURIComponent(n)}`}
            className={`rounded-full px-4 py-2 text-lg shadow-sm ${n === selected ? "bg-sky-500 text-white" : "bg-white"}`}
          >
            {n === NO_NAME ? "이름 없음" : n}
          </Link>
        ))}
      </nav>
      <MeasurementFlow />
      <Summary report={report} />
      <Growth books={report.books} />
      <StoryGrammarCard books={report.books} pending={story.pending} unavailable={story.unavailable} />
      <Vocabulary report={report} />
      <Support stages={report.totals.stages} />
      <Words report={report} />
      {child && <ObservationDraft child={child} />}
      <Transcripts books={report.books} />
    </>
  );
}

function Card({ title, children, note, metrics }: { title: string; children: React.ReactNode; note?: string; metrics?: MetricId[] }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
      {note && <p className="text-sm text-zinc-400">{note}</p>}
      {metrics?.map((id) => (
        <MetricInfo key={id} id={id} />
      ))}
    </section>
  );
}

// 지표마다 정의·계산·근거 문헌·해석 주의를 펼쳐 볼 수 있게 한다
function MetricInfo({ id }: { id: MetricId }) {
  const m = METRICS[id];
  return (
    <details className="rounded-xl bg-sky-50 px-4 py-2 text-sm">
      <summary className="cursor-pointer text-sky-800">ⓘ 측정 근거: {m.name}</summary>
      <dl className="mt-2 grid gap-2 text-zinc-700 sm:grid-cols-[6rem_1fr]">
        <dt className="font-medium text-zinc-500">무엇을</dt>
        <dd>{m.definition}</dd>
        <dt className="font-medium text-zinc-500">계산</dt>
        <dd>{m.formula}</dd>
        <dt className="font-medium text-zinc-500">근거</dt>
        <dd>
          <ul className="list-disc pl-4">
            {m.basis.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </dd>
        <dt className="font-medium text-zinc-500">해석 주의</dt>
        <dd>{m.caution}</dd>
      </dl>
    </details>
  );
}

const FLOW = [
  {
    icon: "📖",
    title: "그림책 만들기",
    desc: "토리가 묻고, 대답하기 어려우면 질문을 좁히거나 보기를 줘요. 어떤 도움을 받았는지 함께 기록해요.",
  },
  {
    icon: "🎙️",
    title: "발화 수집",
    desc: "아이의 말을 음성인식으로 받아 적고, 인식 신뢰도를 남겨요.",
  },
  {
    icon: "🔍",
    title: "발화 선별",
    desc: `카드를 눌러 고른 대답, 인식 신뢰도 ${MIN_STT_CONFIDENCE * 100}% 미만은 빼고 아이가 직접 한 말만 써요.`,
  },
  {
    icon: "📏",
    title: "지표 산출",
    desc: "발화 길이, 어휘 다양도, 이야기 구조, 혼자 답한 비율. 지표마다 근거 문헌이 있어요.",
  },
  {
    icon: "📈",
    title: "성장 기록",
    desc: `또래와 비교하지 않고 같은 아이의 회차별 변화를 봐요. 대답 ${RELIABLE_UTTERANCES}개 미만은 참고치예요.`,
  },
];

function MeasurementFlow() {
  return (
    <Card title="어떻게 측정하나요" note={`토리의 질문 방식 근거: ${QUESTION_DESIGN_BASIS}`}>
      <ol className="grid gap-2 sm:grid-cols-5">
        {FLOW.map((f, i) => (
          <li key={f.title} className="relative flex flex-col gap-1 rounded-xl bg-zinc-50 p-3">
            <span className="text-sm text-zinc-400">
              {i + 1}단계 {f.icon}
            </span>
            <b>{f.title}</b>
            <span className="text-sm text-zinc-500">{f.desc}</span>
            {i < FLOW.length - 1 && (
              <span className="absolute top-1/2 -right-2 z-10 hidden -translate-y-1/2 text-zinc-300 sm:block" aria-hidden>
                ▶
              </span>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex flex-col rounded-xl bg-zinc-50 p-3">
      <span className="text-sm text-zinc-500">{label}</span>
      <span className="text-3xl font-bold">{value}</span>
      {sub && <span className="text-xs text-zinc-400">{sub}</span>}
    </div>
  );
}

function Summary({ report }: { report: ChildReport }) {
  const t = report.totals;
  return (
    <Card
      title="한눈에 보기"
      note={`아이가 직접 말한 대답만 셉니다. 그림 카드를 고른 대답, 음성인식 신뢰도 ${MIN_STT_CONFIDENCE * 100}% 미만은 빼요 (뺀 대답 ${t.excluded}개).`}
    >
      {!t.reliable && (
        <p className="rounded-xl bg-amber-50 px-4 py-2 text-amber-700">
          참고치: 아직 대답이 {t.utterances}개예요. 자발화 분석은 보통 대답 {RELIABLE_UTTERANCES}개 이상을 표본으로 삼아요. 그 전까지는 흐름만 참고해 주세요.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="만든 그림책" value={`${t.books}권`} />
        <Stat label="아이 대답" value={`${t.utterances}개`} />
        <Stat label="평균 발화 길이" value={t.avgEojeol === null ? "-" : `${t.avgEojeol}어절`} sub="MLU-어절" />
        <Stat label="혼자 답한 비율" value={t.independence === null ? "-" : `${Math.round(t.independence * 100)}%`} sub="열린 질문에 대답" />
        <Stat label="쓴 낱말(누적)" value={`${t.differentWords}개`} sub="서로 다른 어절" />
        <Stat label="대답 없음" value={t.noAnswerRate === null ? "-" : `${Math.round(t.noAnswerRate * 100)}%`} sub="질문 중 비율" />
      </div>
    </Card>
  );
}

function bookPoints(books: BookReport[], pick: (b: BookReport) => number | null, detail?: (b: BookReport) => string): TrendPoint[] {
  return books.map((b, i) => ({
    x: `${i + 1}권`,
    title: `${new Date(b.createdAt).toLocaleDateString("ko-KR")} · ${b.title}`,
    value: pick(b),
    detail: detail?.(b),
  }));
}

function Growth({ books }: { books: BookReport[] }) {
  const maxMlu = Math.max(4, Math.ceil(Math.max(0, ...books.map((b) => b.avgEojeol ?? 0))));
  const mluTicks = [0, Math.round(maxMlu / 2), maxMlu];
  return (
    <Card
      title="그림책마다 달라진 점"
      note="점 하나가 그림책 한 권이에요. 한 권은 대답이 적어 오르내림이 클 수 있으니, 몇 권에 걸친 흐름을 봐 주세요. 점에 손을 대면 자세한 값이 보여요."
      metrics={["mlu", "independence"]}
    >
      <div className="grid gap-4 md:grid-cols-3">
        <TrendChart
          label="평균 발화 길이 (MLU-어절)"
          unit="eojeol"
          max={maxMlu}
          ticks={mluTicks}
          points={bookPoints(
            books,
            (b) => b.avgEojeol,
            (b) => `대답 ${b.utterances}개`,
          )}
          empty="아직 아이가 직접 한 대답이 없어요."
        />
        <TrendChart
          label="혼자 답한 비율"
          unit="percent"
          max={1}
          ticks={[0, 0.5, 1]}
          points={bookPoints(
            books,
            (b) => b.independence,
            (b) => `열린 ${b.stages.open} · 좁힌 ${b.stages.narrowed} · 보기 ${b.stages.choice}`,
          )}
          empty="아직 기록이 없어요."
        />
        <TrendChart
          label="이야기 구조 (요소 수)"
          unit="score"
          max={6}
          ticks={[0, 3, 6]}
          points={bookPoints(
            books,
            (b) => b.story?.score ?? null,
            (b) =>
              b.story
                ? STORY_ELEMENTS.filter((e) => b.story!.found[e.key].length)
                    .map((e) => e.label)
                    .join(", ") || "요소 없음"
                : "분석 전",
          )}
          empty="이야기 구조를 아직 분석하지 않았어요."
        />
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-zinc-500">표로 보기</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left">
            <thead className="text-zinc-500">
              <tr>
                <th className="py-2 pr-3 font-medium">날짜</th>
                <th className="py-2 pr-3 font-medium">그림책</th>
                <th className="py-2 pr-3 font-medium">대답</th>
                <th className="py-2 pr-3 font-medium">평균 발화 길이</th>
                <th className="py-2 pr-3 font-medium">혼자 답한 비율</th>
                <th className="py-2 pr-3 font-medium">이야기 구조</th>
                <th className="py-2 font-medium">대답 없음</th>
              </tr>
            </thead>
            <tbody>
              {books.map((b) => (
                <tr key={b.id} className="border-t border-zinc-100">
                  <td className="py-2 pr-3 whitespace-nowrap text-zinc-500">{new Date(b.createdAt).toLocaleDateString("ko-KR")}</td>
                  <td className="py-2 pr-3">
                    <Link href={`/book/${b.id}`} className="underline">
                      {b.title}
                    </Link>
                  </td>
                  <td className="py-2 pr-3">{b.utterances}</td>
                  <td className="py-2 pr-3">{b.avgEojeol ?? "-"}</td>
                  <td className="py-2 pr-3">{b.independence === null ? "-" : `${Math.round(b.independence * 100)}%`}</td>
                  <td className="py-2 pr-3">{b.story ? `${b.story.score}/6` : "-"}</td>
                  <td className="py-2">{b.noAnswer}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Card>
  );
}

function StoryGrammarCard({ books, pending, unavailable }: { books: BookReport[]; pending: number; unavailable: boolean }) {
  const recent = [...books].reverse().slice(0, 8);
  return (
    <Card
      title="이야기 구조"
      note="AI가 아이의 대답을 이야기 요소로 나누고, 근거로 든 문장이 아이가 실제로 한 말과 글자 그대로 같을 때만 ●로 표시해요. ●에 손을 대면 근거 문장이 보여요. 선생님이 근거를 보고 확인해 주세요."
      metrics={["story"]}
    >
      {unavailable && pending > 0 && (
        <p className="rounded-xl bg-zinc-50 px-4 py-2 text-zinc-500">
          AI 키가 없는 모드라 이야기 구조를 분석하지 못했어요 (그림책 {pending}
          권).
        </p>
      )}
      {!unavailable && pending > 0 && (
        <p className="rounded-xl bg-zinc-50 px-4 py-2 text-zinc-500">그림책 {pending}권은 아직 분석 중이에요. 잠시 뒤 새로고침해 주세요.</p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-center text-sm">
          <thead className="text-zinc-500">
            <tr>
              <th className="py-2 pr-3 text-left font-medium">그림책</th>
              {STORY_ELEMENTS.map((e) => (
                <th key={e.key} className="px-2 py-2 font-medium" title={e.desc}>
                  {e.label}
                </th>
              ))}
              <th className="px-2 py-2 font-medium">요소 수</th>
            </tr>
          </thead>
          <tbody>
            {recent.map((b) => (
              <tr key={b.id} className="border-t border-zinc-100">
                <td className="py-2 pr-3 text-left">
                  <span className="text-zinc-400">{new Date(b.createdAt).toLocaleDateString("ko-KR")}</span> {b.title}
                </td>
                {STORY_ELEMENTS.map((e) => {
                  const quotes = b.story?.found[e.key] ?? [];
                  return (
                    <td key={e.key} className="px-2 py-2" title={quotes.length ? quotes.map((q) => `“${q}”`).join("\n") : undefined}>
                      {!b.story ? (
                        <span className="text-zinc-300">·</span>
                      ) : quotes.length ? (
                        <span className="text-sky-600">●</span>
                      ) : (
                        <span className="text-zinc-300">○</span>
                      )}
                    </td>
                  );
                })}
                <td className="px-2 py-2 font-medium">{b.story ? `${b.story.score}/6` : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="grid gap-1 text-sm text-zinc-500 sm:grid-cols-3">
        {STORY_ELEMENTS.map((e) => (
          <li key={e.key}>
            <b className="text-zinc-700">{e.label}</b> {e.desc}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Vocabulary({ report }: { report: ChildReport }) {
  const { windows, leftover } = report.vocabulary;
  return (
    <Card
      title={`어휘 다양도 (어절 ${NDW_WINDOW_EOJEOL}개 구간)`}
      note={`말을 많이 하면 서로 다른 낱말도 저절로 늘어나서, 아이의 대답을 이어 어절 ${NDW_WINDOW_EOJEOL}개씩 같은 크기로 잘라 비교해요. 다음 구간까지 ${NDW_WINDOW_EOJEOL - leftover}어절 남았어요.`}
      metrics={["ndw"]}
    >
      <div className="max-w-md">
        <TrendChart
          label={`구간별 서로 다른 어절 수 (NDW-${NDW_WINDOW_EOJEOL})`}
          unit="count"
          max={NDW_WINDOW_EOJEOL}
          ticks={[0, NDW_WINDOW_EOJEOL / 2, NDW_WINDOW_EOJEOL]}
          points={windows.map((w) => ({
            x: `${w.index}구간`,
            title: `${w.index}구간 (~${new Date(w.endDate).toLocaleDateString("ko-KR")} ${w.endBookTitle})`,
            value: w.ndw,
            detail: `어절 ${NDW_WINDOW_EOJEOL}개 중 서로 다른 어절`,
          }))}
          empty={`어절 ${NDW_WINDOW_EOJEOL}개가 모이면 첫 구간이 생겨요 (지금 ${leftover}개).`}
        />
      </div>
    </Card>
  );
}

function Chips({ items, empty }: { items: { word: string; count?: number }[]; empty: string }) {
  if (!items.length) return <p className="text-zinc-400">{empty}</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((w) => (
        <li key={w.word} className="rounded-full bg-zinc-100 px-3 py-1">
          {w.word}
          {w.count !== undefined && <span className="ml-1 text-sm text-zinc-400">{w.count}</span>}
        </li>
      ))}
    </ul>
  );
}

function Words({ report }: { report: ChildReport }) {
  const withNew = report.books
    .filter((b) => b.newWords.length)
    .slice(-3)
    .reverse();
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card title="새로 쓴 낱말" note="앞의 그림책에서는 쓰지 않았던 어절이에요. 두 번째 그림책부터 보여요.">
        {withNew.length ? (
          withNew.map((b) => (
            <div key={b.id} className="flex flex-col gap-1">
              <p className="text-sm text-zinc-500">
                {new Date(b.createdAt).toLocaleDateString("ko-KR")} · {b.title}
              </p>
              <Chips items={b.newWords.map((word) => ({ word }))} empty="" />
            </div>
          ))
        ) : (
          <p className="text-zinc-400">그림책이 두 권 이상 쌓이면 보여요.</p>
        )}
      </Card>
      <Card title="자주 나온 낱말과 소재" note="소재는 아이 그림에서 알아본 것들이에요.">
        <Chips items={report.frequentWords} empty="아직 없어요." />
        {report.topics.length > 0 && (
          <>
            <p className="text-sm text-zinc-500">그림 소재</p>
            <Chips items={report.topics} empty="" />
          </>
        )}
      </Card>
    </div>
  );
}

const STAGES: {
  key: ScaffoldStage;
  label: string;
  color: string;
  desc: string;
}[] = [
  {
    key: "open",
    label: "열린 질문",
    color: "bg-emerald-400",
    desc: "도움 없이 자유롭게 대답",
  },
  {
    key: "narrowed",
    label: "좁힌 질문",
    color: "bg-amber-400",
    desc: "범위를 좁혀 주자 대답",
  },
  {
    key: "choice",
    label: "선택지",
    color: "bg-rose-400",
    desc: "보기 중에서 골라 대답",
  },
];

function Support({ stages }: { stages: Record<ScaffoldStage, number> }) {
  const total = stages.open + stages.narrowed + stages.choice;
  return (
    <Card
      title="대답할 때 받은 도움 (전체)"
      note="토리는 아이가 대답을 어려워하면 질문을 점점 쉽게 바꿔요. 필요한 도움이 줄어드는 것을 발달로 봐요. 첫 질문은 빼고 셉니다."
      metrics={["independence"]}
    >
      {total === 0 ? (
        <p className="text-zinc-400">아직 없어요.</p>
      ) : (
        <>
          <div className="flex h-4 overflow-hidden rounded-full" aria-hidden>
            {STAGES.map((s) => (stages[s.key] ? <span key={s.key} className={s.color} style={{ width: `${(stages[s.key] / total) * 100}%` }} /> : null))}
          </div>
          <ul className="grid gap-2 sm:grid-cols-3">
            {STAGES.map((s) => (
              <li key={s.key} className="flex items-center gap-2">
                <span className={`size-3 rounded-full ${s.color}`} aria-hidden />
                <span>
                  {s.label} <b>{stages[s.key]}번</b> ({Math.round((stages[s.key] / total) * 100)}%)
                  <span className="block text-sm text-zinc-400">{s.desc}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

const EXCLUDED_STYLE: Record<string, string> = {
  "대답 없음": "text-zinc-400",
  "카드 선택": "text-sky-600",
  "인식 불확실": "text-rose-600",
};

function Transcripts({ books }: { books: BookReport[] }) {
  return (
    <Card title="대화 기록 (전사본)" note="음성인식이 틀렸을 수 있어요. 빨간 표시는 인식 신뢰도가 낮아 지표에서 뺀 대답이에요.">
      {[...books].reverse().map((b) => (
        <details key={b.id} className="rounded-xl bg-zinc-50 px-4 py-3">
          <summary className="cursor-pointer text-lg">
            {new Date(b.createdAt).toLocaleString("ko-KR")} · <b>{b.title}</b> · 대답 {b.transcript.length}개
          </summary>
          {b.drawing && <p className="mt-2 text-sm text-zinc-500">그림: {b.drawing}</p>}
          <ol className="mt-3 flex flex-col gap-3">
            {b.transcript.map((u, i) => (
              <li key={i} className="flex flex-col gap-1">
                <span className="text-sm text-zinc-500">🦊 {u.question}</span>
                <span className={u.excluded ? EXCLUDED_STYLE[u.excluded] : ""}>
                  🧒 {u.answer.trim() || "(대답 없음)"}
                  {u.excluded && u.excluded !== "대답 없음" && <span className="ml-2 text-xs">[{u.excluded}]</span>}
                  {u.confidence !== null && <span className="ml-2 text-xs text-zinc-400">인식 {Math.round(u.confidence * 100)}%</span>}
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-3 flex gap-3 text-sm">
            <a href={`/book/${b.id}/print`} target="_blank" rel="noopener" className="underline">
              📥 그림책 PDF
            </a>
            <a href={`/api/books/${b.id}/log`} className="underline">
              📄 기록 원본(JSON)
            </a>
          </div>
        </details>
      ))}
    </Card>
  );
}
