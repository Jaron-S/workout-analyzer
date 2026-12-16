"use client";

import { formatScore, formatSet } from "@/components/progress/bits";
import type { Layoff } from "@/lib/progress/analyze";
import type { ExerciseProgress } from "@/lib/progress/exercises";
import { toUnit } from "@/lib/progress/sets";
import { parseDay, shortDate } from "@/lib/progress/weeks";
import type { WeightUnit } from "@/lib/types";
import { useMemo } from "react";
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";

interface Point {
	t: number;
	date: string;
	score: number;
	/** Rolling best of the last three sessions: the trend line. */
	trend: number;
	pr: boolean;
	index: number;
}

const ts = (day: string) => parseDay(day).getTime();
const isWeight = (p: ExerciseProgress) => p.measure === "load" || p.measure === "bodyweight" || p.measure === "assisted";

/**
 * Every session's best set as a dot, a line through the rolling best of the
 * last three sessions (one bad day doesn't bend it), and records in amber.
 * Breaks of three weeks or more are shaded.
 */
export function E1rmChart({
	progress,
	from,
	unit,
	layoffs,
	today,
	height = 240,
}: {
	progress: ExerciseProgress;
	/** YYYY-MM-DD; null for all time. */
	from: string | null;
	unit: WeightUnit;
	layoffs: Layoff[];
	today: string;
	height?: number;
}) {
	const conv = (v: number) => (isWeight(progress) ? toUnit(v, unit) : v);
	const points = useMemo<Point[]>(() => {
		const all = progress.sessions.map((s, i, arr) => ({
			t: ts(s.date),
			date: s.date,
			score: conv(s.score),
			trend: conv(Math.max(...arr.slice(Math.max(0, i - 2), i + 1).map((x) => x.score))),
			pr: s.pr,
			index: i,
		}));
		return from ? all.filter((p) => p.date >= from) : all;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [progress, from, unit]);

	if (points.length === 0) return <p className="py-10 text-center text-sm text-muted-foreground">No sessions in this range.</p>;

	const minT = points[0].t;
	const maxT = Math.max(points[points.length - 1].t, minT + 86_400_000);
	const values = points.map((p) => p.score);
	const lo = Math.min(...values);
	const hi = Math.max(...values);
	const pad = Math.max(1, (hi - lo) * 0.15);
	const gaps = layoffs.filter((l) => ts(l.to) >= minT && ts(l.from) <= maxT);
	const yearSpan = maxT - minT > 300 * 86_400_000;

	return (
		<div style={{ height }} className="w-full">
			<ResponsiveContainer width="100%" height="100%">
				<ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
					<CartesianGrid vertical={false} stroke="var(--border)" />
					{gaps.map((g) => (
						<ReferenceArea key={g.from} x1={Math.max(ts(g.from), minT)} x2={Math.min(ts(g.to), maxT)} fill="var(--muted-foreground)" fillOpacity={0.08} ifOverflow="hidden" />
					))}
					<XAxis
						dataKey="t"
						type="number"
						scale="time"
						domain={[minT, maxT]}
						tickFormatter={(t: number) => {
							const d = new Date(t);
							return yearSpan ? d.toLocaleDateString(undefined, { month: "short", year: "2-digit" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
						}}
						tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
						tickLine={false}
						axisLine={{ stroke: "var(--border)" }}
						minTickGap={24}
					/>
					<YAxis
						domain={[Math.floor(lo - pad), Math.ceil(hi + pad)]}
						tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
						tickLine={false}
						axisLine={false}
						width={44}
						allowDecimals={false}
					/>
					<Tooltip
						cursor={{ stroke: "var(--foreground)", strokeOpacity: 0.25 }}
						content={({ active, payload }) => {
							const p = active && (payload?.[0]?.payload as Point | undefined);
							if (!p) return null;
							const s = progress.sessions[p.index];
							return (
								<div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
									<div className="font-medium">
										{shortDate(p.date, today)} {s.pr && <span className="text-brand-text">· Record</span>}
									</div>
									<div className="tabular mt-0.5">
										{formatScore(s.score, progress.measure, unit)} <span className="text-muted-foreground">{isWeight(progress) ? "est. 1RM" : "best"}</span>
									</div>
									<div className="tabular text-muted-foreground">Top set {formatSet(s.top, unit, progress.measure)}</div>
									<div className="tabular text-muted-foreground">{s.hardSets} hard sets</div>
								</div>
							);
						}}
					/>
					<Line dataKey="trend" type="stepAfter" stroke="var(--primary)" strokeOpacity={0.55} strokeWidth={2} dot={false} activeDot={false} isAnimationActive={false} />
					<Scatter dataKey="score" shape={(props: DotProps) => <Dot {...props} />} isAnimationActive={false} />
				</ComposedChart>
			</ResponsiveContainer>
		</div>
	);
}

type DotProps = { cx?: number; cy?: number; payload?: Point };

/** Sessions as small dots; records larger, in amber, with a ring so they stand off the line. */
function Dot({ cx, cy, payload }: DotProps) {
	if (cx === undefined || cy === undefined) return <g />;
	return payload?.pr ? (
		<circle cx={cx} cy={cy} r={5} fill="var(--primary)" stroke="var(--card)" strokeWidth={2} />
	) : (
		<circle cx={cx} cy={cy} r={3.5} fill="var(--foreground)" fillOpacity={0.5} />
	);
}
