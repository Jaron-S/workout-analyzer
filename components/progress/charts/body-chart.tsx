"use client";

import type { BodyTrend } from "@/lib/progress/analyze";
import { toUnit } from "@/lib/progress/sets";
import { parseDay, shortDate } from "@/lib/progress/weeks";
import type { WeightUnit } from "@/lib/types";
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";

/** Logged weigh-ins as dots, with a smoothed line through them. */
export function BodyChart({ body, unit, from, today, height = 180 }: { body: BodyTrend; unit: WeightUnit; from: string | null; today: string; height?: number }) {
	const data = body.points
		.filter((p) => p.weightKg !== null && (!from || p.date >= from))
		.map((p) => ({
			t: parseDay(p.date).getTime(),
			date: p.date,
			weight: Math.round(toUnit(p.weightKg!, unit) * 10) / 10,
			smooth: Math.round(toUnit(p.smoothedKg!, unit) * 10) / 10,
			bf: p.bodyFatPct,
		}));
	// Break the trend line across gaps of six weeks or more rather than drawing through them.
	const withGaps: (Omit<(typeof data)[number], "smooth"> & { smooth: number | null })[] = [];
	for (const [i, d] of data.entries()) {
		if (i > 0 && d.t - data[i - 1].t > 42 * 86_400_000) withGaps.push({ ...d, t: (d.t + data[i - 1].t) / 2, smooth: null, weight: NaN });
		withGaps.push(d);
	}
	if (data.length < 2) return <p className="py-6 text-center text-sm text-muted-foreground">Log your weight in Hevy to see a trend here.</p>;
	const vals = data.map((d) => d.weight);
	const lo = Math.min(...vals);
	const hi = Math.max(...vals);
	const yearSpan = data[data.length - 1].t - data[0].t > 300 * 86_400_000;
	return (
		<div style={{ height }} className="w-full">
			<ResponsiveContainer width="100%" height="100%">
				<ComposedChart data={withGaps} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
					<CartesianGrid vertical={false} stroke="var(--border)" />
					<XAxis
						dataKey="t"
						type="number"
						scale="time"
						domain={["dataMin", "dataMax"]}
						tickFormatter={(t: number) => new Date(t).toLocaleDateString(undefined, yearSpan ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" })}
						tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
						tickLine={false}
						axisLine={{ stroke: "var(--border)" }}
						minTickGap={24}
					/>
					<YAxis domain={[Math.floor(lo - 1), Math.ceil(hi + 1)]} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} width={44} />
					<Tooltip
						cursor={{ stroke: "var(--foreground)", strokeOpacity: 0.25 }}
						content={({ active, payload }) => {
							const d = active && (payload?.[0]?.payload as (typeof data)[number] | undefined);
							if (!d || !Number.isFinite(d.weight)) return null;
							return (
								<div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
									<div className="font-medium">{shortDate(d.date, today)}</div>
									<div className="tabular">
										{d.weight} {unit} <span className="text-muted-foreground">· trend {d.smooth}</span>
									</div>
									{d.bf !== null && <div className="tabular text-muted-foreground">{d.bf}% body fat</div>}
								</div>
							);
						}}
					/>
					<Line dataKey="smooth" type="monotone" connectNulls={false} stroke="var(--primary)" strokeWidth={2} dot={false} activeDot={false} isAnimationActive={false} />
					<Scatter data={data} dataKey="weight" fill="var(--foreground)" fillOpacity={0.45} isAnimationActive={false} shape={(p: { cx?: number; cy?: number }) => (p.cx === undefined ? <g /> : <circle cx={p.cx} cy={p.cy} r={3} fill="var(--foreground)" fillOpacity={0.45} />)} />
				</ComposedChart>
			</ResponsiveContainer>
		</div>
	);
}
