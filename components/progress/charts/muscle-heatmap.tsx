"use client";

import { TierBadge } from "@/components/status";
import volumeLandmarks from "@/data/volume-landmarks.json";
import { TIER_ORDER, TONE_VAR, ZONES } from "@/lib/design";
import { tierOf } from "@/lib/priority-analysis";
import type { WeekVolume } from "@/lib/progress/volume";
import { shortDate } from "@/lib/progress/weeks";
import type { PriorityTier, VolumeLandmarks } from "@/lib/types";
import { cn } from "@/lib/utils";
import { getVolumeZone } from "@/lib/volume-calculator";
import { useState } from "react";

const LANDMARKS = volumeLandmarks as VolumeLandmarks;

/**
 * Muscles by week, each cell coloured by where that week's sets landed
 * against the muscle's landmarks: the same colours as the planner's volume
 * bars, so "optimal green" means the same thing on both sides.
 */
export function MuscleHeatmap({
	weeks,
	priorities,
	muscles,
	onSelect,
	today,
}: {
	weeks: WeekVolume[];
	priorities: Partial<Record<PriorityTier, string[]>>;
	/** Rows to show, in order. */
	muscles: string[];
	onSelect?: (muscle: string) => void;
	today: string;
}) {
	const [hover, setHover] = useState<{ muscle: string; week: string } | null>(null);
	const hovered = hover && weeks.find((w) => w.week === hover.week);
	const hoverSets = hovered ? hovered.muscles[hover!.muscle] ?? 0 : 0;

	return (
		<div className="space-y-3">
			<div className="overflow-x-auto">
				<table className="w-full table-fixed border-separate" style={{ borderSpacing: "2px", minWidth: 120 + weeks.length * 10 }}>
					<colgroup>
						<col className="w-28 sm:w-32" />
						{weeks.map((w) => (
							<col key={w.week} />
						))}
					</colgroup>
					<thead>
						<tr>
							<th className="sr-only">Muscle</th>
							{weeks.map((w, i) => (
								<th key={w.week} className="h-4 overflow-visible p-0 text-left align-bottom text-[10px] font-normal text-muted-foreground">
									{/* Labels overhang their column so every week stays the same width. */}
									<div className="w-0 whitespace-nowrap">{i % 4 === 0 ? shortDate(w.week, today) : <span className="sr-only">{shortDate(w.week, today)}</span>}</div>
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{muscles.map((m) => {
							const tier = tierOf(priorities, m);
							return (
								<tr key={m} className={cn(onSelect && "cursor-pointer")} onClick={() => onSelect?.(m)}>
									<th scope="row" className="truncate pr-2 text-left text-xs font-medium whitespace-nowrap">
										<span className="inline-flex items-center gap-1.5">
											{tier ? <TierBadge tier={tier} className="h-4 min-w-4 text-[10px]" /> : <span className="w-4" />}
											<span className="truncate">{m}</span>
										</span>
									</th>
									{weeks.map((w) => {
										const sets = w.muscles[m] ?? 0;
										const tone = sets > 0 ? ZONES[getVolumeZone(sets, LANDMARKS, m)].tone : null;
										const isHover = hover?.muscle === m && hover.week === w.week;
										return (
											<td
												key={w.week}
												onMouseEnter={() => setHover({ muscle: m, week: w.week })}
												onMouseLeave={() => setHover(null)}
												className="h-5 rounded-[3px] p-0"
												style={{
													background: tone ? `color-mix(in oklch, ${TONE_VAR[tone]} 78%, transparent)` : "var(--muted)",
													outline: isHover ? "2px solid var(--foreground)" : undefined,
													outlineOffset: -1,
												}}
												aria-label={`${m}, week of ${shortDate(w.week, today)}: ${sets.toFixed(1)} sets`}
												title={`${m} · week of ${shortDate(w.week, today)} · ${sets.toFixed(1)} sets${tone ? ` · ${ZONES[getVolumeZone(sets, LANDMARKS, m)].label}` : ""}`}
											/>
										);
									})}
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
			<div className="flex min-h-5 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
				{hover ? (
					<span>
						<span className="font-medium text-foreground">{hover.muscle}</span>, week of {shortDate(hover.week, today)}:{" "}
						<span className="tabular font-medium text-foreground">{hoverSets.toFixed(1)}</span> hard sets
						{hovered?.sessions === 0 && " (no workouts)"}
					</span>
				) : (
					<HeatLegend />
				)}
			</div>
		</div>
	);
}

export function HeatLegend() {
	const tones = ["below-mv", "mv-mev", "mev-mav", "mav", "mav-mrv", "above-mrv"] as const;
	return (
		<span className="flex flex-wrap items-center gap-x-3 gap-y-1">
			{tones.map((z) => (
				<span key={z} className="inline-flex items-center gap-1">
					<span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: TONE_VAR[ZONES[z].tone] }} />
					{ZONES[z].label}
				</span>
			))}
		</span>
	);
}

/** Muscles in priority order, then the rest that were trained. */
export function orderedMuscles(priorities: Partial<Record<PriorityTier, string[]>>, weeks: WeekVolume[]): string[] {
	const prioritised = TIER_ORDER.flatMap((t) => priorities[t] ?? []);
	const trained = new Set(weeks.flatMap((w) => Object.keys(w.muscles)));
	const rest = Object.keys(LANDMARKS).filter((m) => !prioritised.includes(m) && trained.has(m));
	return [...prioritised.filter((m) => LANDMARKS[m]), ...rest];
}
