'use client';

import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatDate } from '@/lib/format';
import { cssVars } from './motion';

const INK = '#151515';
const MUTED = '#5f5f57';
const GRID = '#e2e2da';
const PLAN = '#d6262e';
const TEST = '#0e8a4b';
/** Score bands, matching the verdict colours used on results. */
export const BAND = { good: '#0e8a4b', fair: '#e0a000', low: '#d6262e' };
export const bandOf = (percent: number) => (percent >= 75 ? BAND.good : percent >= 50 ? BAND.fair : BAND.low);

const axis = { fontSize: 12, fill: MUTED };

function ChartTooltip({ active, payload, label, unit }: { active?: boolean; payload?: { name: string; value: number; color: string; payload?: { quizTitle?: string } }[]; label?: string; unit?: string }) {
  if (!active || !payload?.length) return null;
  const title = payload[0]?.payload?.quizTitle;
  return (
    <div className="max-w-60 rounded-lg bg-ink px-3 py-2 text-xs text-white shadow-raised">
      <p className="font-bold text-white">{label}</p>
      {title && <p className="mb-1 truncate text-white/65">{title}</p>}
      {payload.map((p) => (
        <p key={p.name} className="mt-0.5 flex items-center gap-2 text-white/75">
          <span className="size-2.5 rounded-full border-2 border-white/80" style={{ background: p.color }} />
          {p.name}: <span className="tabular font-bold text-white">{Math.round(p.value * 10) / 10}{unit}</span>
        </p>
      ))}
    </div>
  );
}

function LegendItem({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="h-1.5 w-5 rounded-full" style={{ background: color }} />
      <span className="text-muted">{label}</span>
      <span className="tabular font-extrabold text-ink">{value}</span>
    </span>
  );
}

/** X-axis label; the current week is set in ink so "now" is easy to find. */
function WeekTick({ x, y, value, now }: { x: number; y: number; value: string; now: boolean }) {
  return (
    <text x={x} y={(y ?? 0) + 12} textAnchor="middle" fontSize={12} fontWeight={now ? 800 : 500} fill={now ? INK : MUTED}>
      {now ? 'This wk' : value}
    </text>
  );
}

export function WeeklyActivityChart({ data }: { data: { week: string; topicsCompleted: number; quizzesTaken: number }[] }) {
  // Every week gets an empty track the full height of the chart, so quiet weeks still read as weeks.
  const step = Math.max(1, Math.ceil(Math.max(...data.map((d) => Math.max(d.topicsCompleted, d.quizzesTaken)), 1) / 4));
  const yTop = step * 4;
  const rows = data.map((d) => ({ ...d, trackA: yTop, trackB: yTop, label: formatDate(d.week, { day: 'numeric', month: 'short' }) }));
  const topics = data.reduce((s, d) => s + d.topicsCompleted, 0);
  const quizzes = data.reduce((s, d) => s + d.quizzesTaken, 0);
  return (
    <div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
        <LegendItem color={PLAN} label="Topics" value={topics} />
        <LegendItem color={TEST} label="Quizzes" value={quizzes} />
      </div>
      <div className="mt-3 h-52 w-full" role="img" aria-label={`Topics completed and quizzes taken per week over the last eight weeks: ${topics} topics and ${quizzes} quizzes in total`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, left: -28, bottom: 0 }} barGap={4} barCategoryGap="24%">
            <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="3 5" />
            <XAxis dataKey="label" tick={(p) => <WeekTick x={Number(p.x)} y={Number(p.y)} value={String(p.payload?.value ?? '')} now={(p.payload?.index ?? p.index) === rows.length - 1} />} tickLine={false} axisLine={false} interval="preserveStartEnd" />
            <XAxis xAxisId="track" dataKey="label" hide />
            <YAxis domain={[0, yTop]} ticks={[0, step, step * 2, step * 3, yTop]} allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: INK, fillOpacity: 0.05 }} content={<ChartTooltip />} />
            {['trackA', 'trackB'].map((k) => (
              <Bar key={k} xAxisId="track" dataKey={k} fill="#efefe9" radius={6} maxBarSize={14} isAnimationActive={false} tooltipType="none" legendType="none" />
            ))}
            <Bar
              dataKey="topicsCompleted"
              name="Topics completed"
              fill={PLAN}
              radius={[6, 6, 2, 2]}
              maxBarSize={14}
              animationBegin={250}
              animationDuration={900}
              animationEasing="ease-out"
            />
            <Bar
              dataKey="quizzesTaken"
              name="Quizzes taken"
              fill={TEST}
              radius={[6, 6, 2, 2]}
              maxBarSize={14}
              animationBegin={450}
              animationDuration={900}
              animationEasing="ease-out"
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Each attempt is a station coloured by score band; the latest one is "you are here". */
function StationDot({ cx, cy, value, index, last }: { cx?: number; cy?: number; value?: number; index?: number; last: number }) {
  if (cx == null || cy == null || value == null) return null;
  if (index === last) {
    return (
      <g>
        <circle cx={cx} cy={cy} r={12} fill="#ffc20e" fillOpacity={0.4} />
        <circle cx={cx} cy={cy} r={6.5} fill="#fff" stroke={INK} strokeWidth={3.5} />
        <text x={cx} y={cy - 18} textAnchor="middle" fontSize={13} fontWeight={800} fill={INK}>
          {Math.round(value)}%
        </text>
      </g>
    );
  }
  return <circle cx={cx} cy={cy} r={5.5} fill={bandOf(value)} stroke="#fff" strokeWidth={2.5} />;
}

export function ScoreTrendChart({ data }: { data: { date: string; percent: number; quizTitle: string }[] }) {
  const rows = data.map((d, i) => ({ ...d, label: `${i + 1}. ${formatDate(d.date, { day: 'numeric', month: 'short' })}` }));
  const last = rows.length - 1;
  return (
    <div className="h-60 w-full" role="img" aria-label={`Quiz score percentage across your last ${rows.length} attempts, latest ${Math.round(rows[last]?.percent ?? 0)} percent`}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 26, right: 16, left: -24, bottom: 0 }}>
          <defs>
            <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={TEST} stopOpacity={0.24} />
              <stop offset="100%" stopColor={TEST} stopOpacity={0} />
            </linearGradient>
          </defs>
          <ReferenceArea y1={75} y2={100} fill={TEST} fillOpacity={0.06} />
          <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="3 5" />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={axis} tickLine={false} axisLine={false} />
          <ReferenceLine
            y={75}
            stroke={TEST}
            strokeDasharray="5 5"
            strokeWidth={1.5}
            label={{ value: 'Good from 75%', position: 'insideBottomLeft', fill: TEST, fontSize: 11, fontWeight: 700 }}
          />
          <Tooltip content={<ChartTooltip unit="%" />} cursor={{ stroke: INK, strokeWidth: 1, strokeDasharray: '3 3' }} />
          <Area type="linear" dataKey="percent" stroke="none" fill="url(#scoreFill)" tooltipType="none" animationDuration={1400} animationEasing="ease-out" />
          <Line
            type="linear"
            dataKey="percent"
            name="Score"
            stroke={TEST}
            strokeWidth={5}
            strokeLinecap="round"
            strokeLinejoin="round"
            dot={(p) => <StationDot key={p.index} cx={p.cx} cy={p.cy} value={p.value as number} index={p.index} last={last} />}
            activeDot={{ r: 8, fill: '#fff', stroke: INK, strokeWidth: 3.5 }}
            animationDuration={1400}
            animationEasing="ease-out"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * A single route split into proportional segments (for example correct / partial /
 * wrong). Segments are laid one after another on arrival.
 */
export function SegmentLine({
  segments,
  label,
  start = 200,
  className,
}: {
  segments: { key: string; value: number; color: string }[];
  label: string;
  start?: number;
  className?: string;
}) {
  const shown = segments.filter((s) => s.value > 0);
  return (
    <div role="img" aria-label={label} className={className}>
      <div className="flex h-2.5 w-full gap-1">
        {shown.map((s, i) => (
          <span
            key={s.key}
            className="grow-x h-full rounded-full"
            style={{ flex: `${s.value} 1 0`, background: s.color, ...cssVars({ '--d': `${start + i * 220}ms`, '--dur': '700ms' }) }}
          />
        ))}
      </div>
    </div>
  );
}
