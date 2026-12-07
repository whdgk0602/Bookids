"use client";

import { useState } from "react";

export type Unit = "eojeol" | "percent" | "score" | "count";

// 서버 화면에서 함수를 넘길 수 없어서 단위 이름으로 받는다
function format(v: number, unit: Unit): string {
  if (unit === "percent") return `${Math.round(v * 100)}%`;
  if (unit === "score") return `${v}/6`;
  if (unit === "eojeol") return `${Math.round(v * 10) / 10}어절`;
  return `${v}개`;
}

export type TrendPoint = { x: string; title: string; value: number | null; detail?: string };

type Props = {
  label: string; // 차트 제목 (지표 이름)
  points: TrendPoint[];
  max: number; // y축 최댓값 (지표마다 고정해 그림책이 늘어도 눈금이 흔들리지 않게)
  unit: Unit;
  ticks: number[];
  empty: string;
};

const W = 320;
const H = 150;
const PAD = { top: 12, right: 12, bottom: 24, left: 34 };
const LINE = "#0284c7"; // sky-600 한 가지 색 (지표 하나만 그린다)

// 그림책(또는 구간)마다 한 점을 찍는 작은 선 그래프. 값이 없는 회차는 선을 끊는다
export default function TrendChart({ label, points, max, unit, ticks, empty }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const valued = points.filter((p) => p.value !== null);
  if (!valued.length) {
    return (
      <figure className="flex flex-col gap-1">
        <figcaption className="font-medium">{label}</figcaption>
        <p className="flex h-[150px] items-center justify-center rounded-xl bg-zinc-50 text-sm text-zinc-400">{empty}</p>
      </figure>
    );
  }

  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const step = points.length > 1 ? innerW / (points.length - 1) : 0;
  const xAt = (i: number) => PAD.left + (points.length > 1 ? i * step : innerW / 2);
  const yAt = (v: number) => PAD.top + innerH - (Math.min(v, max) / max) * innerH;

  // 값이 이어지는 구간마다 선 하나
  const segments: string[] = [];
  let current: string[] = [];
  points.forEach((p, i) => {
    if (p.value === null) {
      if (current.length) segments.push(current.join(" "));
      current = [];
    } else current.push(`${xAt(i)},${yAt(p.value)}`);
  });
  if (current.length) segments.push(current.join(" "));

  const labelEvery = Math.ceil(points.length / 8);
  const active = hover !== null ? points[hover] : null;

  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="font-medium">{label}</figcaption>
      <div className="relative" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${label} 그림책별 변화`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={yAt(t)} y2={yAt(t)} stroke="#e4e4e7" strokeWidth={1} />
              <text x={PAD.left - 6} y={yAt(t)} textAnchor="end" dominantBaseline="middle" className="fill-zinc-400 text-[10px]">
                {format(t, unit)}
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            i % labelEvery === 0 || i === points.length - 1 ? (
              <text key={i} x={xAt(i)} y={H - 6} textAnchor="middle" className="fill-zinc-400 text-[10px]">
                {p.x}
              </text>
            ) : null,
          )}
          {hover !== null && <line x1={xAt(hover)} x2={xAt(hover)} y1={PAD.top} y2={PAD.top + innerH} stroke="#a1a1aa" strokeWidth={1} strokeDasharray="3 3" />}
          {segments.map((s, i) => (
            <polyline key={i} points={s} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {points.map((p, i) =>
            p.value === null ? null : (
              <circle key={i} cx={xAt(i)} cy={yAt(p.value)} r={hover === i ? 5 : 4} fill={LINE} stroke="white" strokeWidth={2} />
            ),
          )}
          {/* 점보다 넓은 마우스 영역 */}
          {points.map((_, i) => (
            <rect
              key={i}
              x={xAt(i) - Math.max(step, 24) / 2}
              y={0}
              width={Math.max(step, 24)}
              height={H}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onTouchStart={() => setHover(i)}
            />
          ))}
        </svg>
        {active && hover !== null && (
          <div
            className={`pointer-events-none absolute top-0 z-10 w-max max-w-[14rem] rounded-lg bg-zinc-800 px-3 py-2 text-xs text-white shadow ${
              // 양 끝 점에서는 말풍선이 차트 밖으로 잘리지 않게 안쪽으로 붙인다
              xAt(hover) / W < 0.3 ? "" : xAt(hover) / W > 0.7 ? "-translate-x-full" : "-translate-x-1/2"
            }`}
            style={{ left: `${(xAt(hover) / W) * 100}%` }}
          >
            <p className="font-medium">{active.title}</p>
            <p>{active.value === null ? "값 없음" : format(active.value, unit)}</p>
            {active.detail && <p className="text-zinc-300">{active.detail}</p>}
          </div>
        )}
      </div>
    </figure>
  );
}
