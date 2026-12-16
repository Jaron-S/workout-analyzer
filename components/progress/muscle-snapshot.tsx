"use client";

import { BodyMap, type MuscleTones } from "@/components/body-map";
import { Section, Segmented } from "@/components/progress/bits";
import { TierBadge, ZoneBadge } from "@/components/status";
import volumeLandmarks from "@/data/volume-landmarks.json";
import type { AppNav } from "@/hooks/use-app-nav";
import { ZONES } from "@/lib/design";
import { tierOf } from "@/lib/priority-analysis";
import type { ProgressModel } from "@/lib/progress/analyze";
import { averageMuscles } from "@/lib/progress/volume";
import { weekOf } from "@/lib/progress/weeks";
import type { PriorityTier, VolumeLandmarks } from "@/lib/types";
import { getVolumeZone } from "@/lib/volume-calculator";
import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from "recharts";

const LANDMARKS = volumeLandmarks as VolumeLandmarks;
const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

type Span = "recent" | "last" | "this";

// Around the body, so neighbouring spokes are related: push, pull, arms, core, legs.
const RADAR_ORDER = [
	"Chest", "Front Delts", "Side Delts", "Rear Delts", "Traps", "Neck", "Lats", "Middle Back", "Lower Back",
	"Biceps", "Triceps", "Forearms", "Abs", "Glutes", "Abductors", "Quads", "Hamstrings", "Adductors", "Calves",
];
const radarRank = (m: string) => {
	const i = RADAR_ORDER.indexOf(m);
	return i === -1 ? RADAR_ORDER.length : i;
};

interface Props {
	model: ProgressModel;
	priorities: Partial<Record<PriorityTier, string[]>>;
	/** Muscles in display order (priority first). */
	muscles: string[];
	go: (next: Partial<AppNav>) => void;
}

/** Weekly volume per muscle at a glance: a body map by zone, and a radar of actual against plan. */
export function MuscleSnapshot({ model, priorities, muscles, go }: Props) {
	const [span, setSpan] = useState<Span>("recent");
	const [active, setActive] = useState<string | null>(null);

	const { actual, label } = useMemo(() => {
		const current = weekOf(model.today);
		if (span === "this") {
			const w = model.weeks.find((x) => x.week === current);
			return { actual: w?.muscles ?? {}, label: "this week so far" };
		}
		if (span === "last") {
			const w = model.weeks.filter((x) => x.week < current).at(-1);
			return { actual: w?.muscles ?? {}, label: "last week" };
		}
		const window = new Set(model.adherence.windowWeeks);
		const n = window.size;
		return { actual: averageMuscles(model.weeks.filter((w) => window.has(w.week))), label: `a week, last ${n} training week${n === 1 ? "" : "s"}` };
	}, [model, span]);

	const planned = useMemo(() => new Map(model.checks.map((c) => [c.muscle, c.planned])), [model]);

	const tones = useMemo<MuscleTones>(
		() =>
			Object.fromEntries(
				muscles.map((m) => {
					const sets = actual[m] ?? 0;
					return [m, sets > 0 ? ZONES[getVolumeZone(sets, LANDMARKS, m)].tone : null];
				})
			),
		[muscles, actual]
	);

	// Muscles with neither plan nor sets would only crowd the radar.
	const radar = [...muscles]
		.sort((a, b) => radarRank(a) - radarRank(b))
		.filter((m) => (actual[m] ?? 0) > 0 || (planned.get(m) ?? 0) > 0)
		.map((m) => ({ muscle: m, actual: Math.round((actual[m] ?? 0) * 10) / 10, plan: Math.round((planned.get(m) ?? 0) * 10) / 10 }));

	// Without a routine there's nothing to compare with; say so rather than draw a dot.
	const hasPlan = radar.some((d) => d.plan > 0);

	const shown = active;
	const shownSets = shown ? (actual[shown] ?? 0) : 0;
	const shownTier = shown ? tierOf(priorities, shown) : undefined;

	return (
		<Section
			title="Volume at a glance"
			subtitle={`Hard sets per muscle, ${label}`}
			action={
				<Segmented
					value={span}
					onChange={setSpan}
					options={[
						{ value: "recent", label: "Recent" },
						{ value: "last", label: "Last wk" },
						{ value: "this", label: "This wk" },
					]}
				/>
			}
		>
			<div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
				<div className="space-y-3">
					<BodyMap tones={tones} active={active} onActiveChange={setActive} className="mx-auto w-full max-w-[240px] sm:max-w-[300px]" />
					<div className="flex min-h-12 items-center justify-center text-sm" aria-live="polite">
						{shown ? (
							<button
								type="button"
								onClick={() => go({ tab: "muscles", muscle: shown })}
								className="inline-flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-muted"
							>
								<span className="font-medium">{shown}</span>
								{shownTier && <TierBadge tier={shownTier} />}
								<span className="tabular">
									<span className="font-semibold">{fmt(shownSets)}</span>
									<span className="text-muted-foreground"> sets · plan {fmt(planned.get(shown) ?? 0)}</span>
								</span>
								{shownSets > 0 && <ZoneBadge zone={getVolumeZone(shownSets, LANDMARKS, shown)} />}
								<ChevronRight className="h-4 w-4 text-muted-foreground" />
							</button>
						) : (
							<span className="text-xs text-muted-foreground">Hover or tap a muscle; colours show where it sits against its landmarks.</span>
						)}
					</div>
				</div>

				<div className="space-y-2">
					<div className="aspect-square w-full max-h-[420px]">
						<ResponsiveContainer width="100%" height="100%">
							<RadarChart data={radar} outerRadius="68%" margin={{ top: 8, right: 36, bottom: 8, left: 36 }}>
								<PolarGrid stroke="var(--border)" />
								<PolarAngleAxis
									dataKey="muscle"
									tick={(props) => {
										const p = props as unknown as { x?: number; y?: number; payload?: { value: string }; textAnchor?: string };
										return (
										<text
											x={p.x}
											y={p.y}
											textAnchor={p.textAnchor as "start" | "middle" | "end"}
											dominantBaseline="central"
											fontSize={11}
											fill={active === p.payload?.value ? "var(--foreground)" : "var(--muted-foreground)"}
											fontWeight={active === p.payload?.value ? 600 : 400}
										>
											{p.payload?.value}
										</text>
										);
									}}
								/>
								<PolarRadiusAxis
									// Between the first two spokes, so the scale doesn't sit on a label.
									angle={90 - 180 / Math.max(radar.length, 1)}
									tick={(props) => {
										const p = props as unknown as { x?: number; y?: number; payload?: { value: number } };
										return p.payload?.value ? (
											<text x={p.x} y={p.y} fontSize={10} fill="var(--muted-foreground)" textAnchor="middle" dominantBaseline="central">
												{p.payload.value}
											</text>
										) : (
											<g />
										);
									}}
									axisLine={false}
									tickCount={4}
								/>
								<Radar
									name="Actual"
									dataKey="actual"
									stroke="var(--primary)"
									strokeWidth={2}
									fill="var(--primary)"
									fillOpacity={0.22}
									dot={{ r: 2.5, fill: "var(--primary)", strokeWidth: 0 }}
									isAnimationActive={false}
								/>
								{hasPlan && (
									<Radar
										name="Plan"
										dataKey="plan"
										stroke="var(--foreground)"
										strokeOpacity={0.75}
										strokeDasharray="5 3"
										strokeWidth={1.75}
										fill="none"
										isAnimationActive={false}
									/>
								)}
								<Tooltip
									content={({ active: on, payload }) => {
										const d = on && (payload?.[0]?.payload as (typeof radar)[number] | undefined);
										if (!d) return null;
										return (
											<div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
												<div className="font-medium">{d.muscle}</div>
												<div className="tabular">
													{d.actual} sets{hasPlan && <span className="text-muted-foreground"> · plan {d.plan}</span>}
												</div>
											</div>
										);
									}}
								/>
							</RadarChart>
						</ResponsiveContainer>
					</div>
					<div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
						<span className="inline-flex items-center gap-1.5">
							<span className="h-2.5 w-4 rounded-sm border-2 border-primary bg-primary/25" />
							Actual
						</span>
						{hasPlan ? (
							<span className="inline-flex items-center gap-1.5">
								<span className="h-0 w-4 border-t-2 border-dashed border-foreground/75" />
								Plan
							</span>
						) : (
							<span>No routine to compare with yet. Build or import one in Plan to see it here.</span>
						)}
					</div>
				</div>
			</div>
		</Section>
	);
}
