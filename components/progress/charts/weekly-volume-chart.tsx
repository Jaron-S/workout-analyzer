"use client";

import volumeLandmarks from "@/data/volume-landmarks.json";
import { TONE_VAR, ZONES } from "@/lib/design";
import type { WeekVolume } from "@/lib/progress/volume";
import { shortDate } from "@/lib/progress/weeks";
import type { VolumeLandmarks } from "@/lib/types";
import { getVolumeZone } from "@/lib/volume-calculator";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const LANDMARKS = volumeLandmarks as VolumeLandmarks;

/**
 * A muscle's hard sets per week, each bar coloured by its volume zone, over
 * the band the muscle should land in (its tier's target, else the MAV sweet
 * spot). A dashed line marks what the routine plans.
 */
export function WeeklyVolumeChart({
	muscle,
	weeks,
	planned,
	target,
	today,
	height = 220,
}: {
	muscle: string;
	weeks: WeekVolume[];
	planned: number;
	target?: [number, number];
	today: string;
	height?: number;
}) {
	const l = LANDMARKS[muscle];
	const data = weeks.map((w) => ({ week: w.week, sets: Math.round((w.muscles[muscle] ?? 0) * 10) / 10, sessions: w.sessions }));
	const [bandLo, bandHi] = target ?? [l.mav_min, l.mav_max];
	const max = Math.max(l.mrv, planned, ...data.map((d) => d.sets)) * 1.08;

	return (
		<div style={{ height }} className="w-full">
			<ResponsiveContainer width="100%" height="100%">
				<BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }} barCategoryGap={2}>
					<CartesianGrid vertical={false} stroke="var(--border)" />
					<ReferenceArea y1={bandLo} y2={bandHi} fill="var(--status-optimal)" fillOpacity={0.12} ifOverflow="extendDomain" />
					<XAxis
						dataKey="week"
						tickFormatter={(w: string) => shortDate(w, today)}
						tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
						tickLine={false}
						axisLine={{ stroke: "var(--border)" }}
						minTickGap={20}
					/>
					<YAxis domain={[0, Math.ceil(max)]} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
					{planned > 0 && (
						<ReferenceLine
							y={planned}
							stroke="var(--foreground)"
							strokeOpacity={0.6}
							strokeDasharray="4 3"
							label={{ value: "Plan", position: "insideTopRight", fontSize: 10, fill: "var(--muted-foreground)" }}
						/>
					)}
					<Tooltip
						cursor={{ fill: "var(--foreground)", fillOpacity: 0.05 }}
						content={({ active, payload }) => {
							const d = active && (payload?.[0]?.payload as (typeof data)[number] | undefined);
							if (!d) return null;
							const zone = d.sets > 0 ? ZONES[getVolumeZone(d.sets, LANDMARKS, muscle)] : null;
							return (
								<div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
									<div className="font-medium">Week of {shortDate(d.week, today)}</div>
									<div className="tabular">
										{d.sets} hard sets {zone && <span className="text-muted-foreground">· {zone.label}</span>}
									</div>
									<div className="text-muted-foreground">{d.sessions === 0 ? "No workouts" : `${d.sessions} workout${d.sessions === 1 ? "" : "s"}`}</div>
								</div>
							);
						}}
					/>
					<Bar dataKey="sets" radius={[3, 3, 0, 0]} isAnimationActive={false}>
						{data.map((d) => (
							<Cell key={d.week} fill={d.sets > 0 ? TONE_VAR[ZONES[getVolumeZone(d.sets, LANDMARKS, muscle)].tone] : "transparent"} />
						))}
					</Bar>
				</BarChart>
			</ResponsiveContainer>
		</div>
	);
}
