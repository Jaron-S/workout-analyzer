"use client";

import { BackButton, formatScore, Section, Segmented, Stat, TrendBadge } from "@/components/progress/bits";
import { orderedMuscles } from "@/components/progress/charts/muscle-heatmap";
import { MuscleSnapshot } from "@/components/progress/muscle-snapshot";
import { WeeklyVolumeChart } from "@/components/progress/charts/weekly-volume-chart";
import { TierBadge, VolumeBar, ZoneBadge } from "@/components/status";
import volumeLandmarks from "@/data/volume-landmarks.json";
import type { AppNav } from "@/hooks/use-app-nav";
import { ZONES } from "@/lib/design";
import { useExercises } from "@/lib/exercise-context";
import { tierOf } from "@/lib/priority-analysis";
import type { ProgressModel } from "@/lib/progress/analyze";
import type { PlanCheck } from "@/lib/progress/plan";
import { shortDate } from "@/lib/progress/weeks";
import type { PriorityTier, VolumeLandmarks, WeightUnit } from "@/lib/types";
import { cn } from "@/lib/utils";
import { getVolumeZone } from "@/lib/volume-calculator";
import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";

const LANDMARKS = volumeLandmarks as VolumeLandmarks;
const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

interface Props {
	model: ProgressModel;
	priorities: Partial<Record<PriorityTier, string[]>>;
	unit: WeightUnit;
	go: (next: Partial<AppNav>) => void;
}

export function MusclesList({ model, priorities, go }: Props) {
	const muscles = useMemo(() => {
		const ordered = orderedMuscles(priorities, model.weeks);
		const planned = model.checks.filter((c) => c.planned > 0).map((c) => c.muscle);
		return [...ordered, ...planned.filter((m) => !ordered.includes(m))];
	}, [priorities, model]);
	const checks = new Map(model.checks.map((c) => [c.muscle, c]));
	const window = model.adherence.windowWeeks.length;

	return (
		<div className="space-y-4">
		<MuscleSnapshot model={model} priorities={priorities} muscles={muscles} go={go} />
		<Section
			title="Muscles"
			subtitle={`Average hard sets a week over your last ${window} training week${window === 1 ? "" : "s"}, against your plan and each muscle's target`}
		>
			<ul className="-mx-2 divide-y divide-border/60">
				{muscles.map((m) => {
					const c = checks.get(m);
					const tier = tierOf(priorities, m);
					const actual = c?.actual ?? 0;
					const zone = getVolumeZone(actual, LANDMARKS, m);
					const trend = model.muscles.get(m);
					const short = c && c.targetMin !== undefined && actual < c.targetMin * 0.9;
					return (
						<li key={m}>
							<button type="button" onClick={() => go({ muscle: m })} className="w-full space-y-2 rounded-lg px-2 py-3 text-left hover:bg-surface">
								<div className="flex items-center gap-2">
									{tier && <TierBadge tier={tier} />}
									<span className="truncate text-sm font-medium">{m}</span>
									{short && <span className="text-[11px] font-medium text-status-under">Below target</span>}
									<span className="ml-auto flex items-center gap-2">
										{trend?.pctPer4Weeks != null && (
											<span className={cn("tabular hidden text-xs sm:inline", trend.pctPer4Weeks >= 1 ? "text-status-optimal" : trend.pctPer4Weeks <= -1.5 ? "text-status-under" : "text-muted-foreground")}>
												Strength {trend.pctPer4Weeks > 0 ? "+" : ""}
												{trend.pctPer4Weeks.toFixed(1)}%/mo
											</span>
										)}
										<span className="tabular w-24 text-right text-sm">
											<span className="font-semibold">{fmt(actual)}</span>
											<span className="text-xs text-muted-foreground"> / {fmt(c?.planned ?? 0)} plan</span>
										</span>
										<ChevronRight className="h-4 w-4 text-muted-foreground" />
									</span>
								</div>
								<VolumeBar
									sets={actual}
									landmarks={LANDMARKS[m]}
									tone={ZONES[zone].tone}
									target={c?.targetMin !== undefined ? [c.targetMin, c.targetMax!] : undefined}
									marker={c?.planned}
								/>
							</button>
						</li>
					);
				})}
			</ul>
		</Section>
		</div>
	);
}

const CAUSE_LABEL: Record<string, string> = {
	"day-missed": "Day missed",
	skipped: "Skipped",
	"fewer-sets": "Fewer sets",
	"easy-sets": "Not hard enough",
};

export function MuscleDetail({ model, priorities, unit, go, muscle }: Props & { muscle: string }) {
	const { getExercise } = useExercises();
	const [range, setRange] = useState<"12" | "26" | "52">("26");
	const c: PlanCheck | undefined = model.checks.find((x) => x.muscle === muscle);
	const tier = tierOf(priorities, muscle);
	const trend = model.muscles.get(muscle);
	const l = LANDMARKS[muscle];
	if (!l) return null;
	const actual = c?.actual ?? 0;
	const zone = getVolumeZone(actual, LANDMARKS, muscle);
	const target: [number, number] | undefined = c?.targetMin !== undefined ? [c.targetMin, c.targetMax!] : undefined;
	const name = (id: string) => getExercise(id)?.name ?? model.exercises.get(id)?.name ?? id;
	const under = c && c.targetMin !== undefined && actual < c.targetMin * 0.9;

	return (
		<div className="space-y-4">
			<BackButton onClick={() => go({ muscle: null })} label="Muscles" />
			<div className="flex flex-wrap items-center gap-2">
				<h2 className="text-xl font-semibold tracking-tight">{muscle}</h2>
				{tier && <TierBadge tier={tier} />}
				{actual > 0 && <ZoneBadge zone={zone} />}
			</div>
			<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
				<Stat label="Sets a week, recently" value={fmt(actual)} tone={under ? "bad" : undefined} sub={`last ${model.adherence.windowWeeks.length} training weeks`} />
				<Stat label="Planned" value={fmt(c?.planned ?? 0)} sub="in your routine" />
				<Stat label={tier ? `${tier}-tier target` : "Sweet spot (MAV)"} value={target ? `${target[0]}–${target[1]}` : `${l.mav_min}–${l.mav_max}`} sub={`MEV ${l.mev} · MRV ${l.mrv}`} />
				<Stat
					label="Strength trend"
					value={trend?.pctPer4Weeks != null ? `${trend.pctPer4Weeks > 0 ? "+" : ""}${trend.pctPer4Weeks.toFixed(1)}%` : "–"}
					tone={trend?.pctPer4Weeks != null ? (trend.pctPer4Weeks >= 1 ? "good" : trend.pctPer4Weeks <= -1.5 ? "bad" : undefined) : undefined}
					sub="a month, across its exercises"
				/>
			</div>

			<Section
				title="Hard sets per week"
				subtitle={`Shaded: ${tier ? `the ${tier}-tier target` : "the MAV sweet spot"}. Dashed: your plan.`}
				action={
					<Segmented
						value={range}
						onChange={setRange}
						options={[
							{ value: "12", label: "12 wk" },
							{ value: "26", label: "6 mo" },
							{ value: "52", label: "1 yr" },
						]}
					/>
				}
			>
				<WeeklyVolumeChart muscle={muscle} weeks={model.weeks.slice(-Number(range))} planned={c?.planned ?? 0} target={target} today={model.today} />
			</Section>

			{c && c.causes.length > 0 && actual < c.planned * 0.9 && (
				<Section title="Where the planned sets went" subtitle="Planned exercises that delivered less than planned for this muscle, sets a week">
					<ul className="space-y-2">
						{c.causes.slice(0, 5).map((x, i) => (
							<li key={`${x.dayId}-${x.exerciseId}-${i}`} className="flex items-center gap-3 rounded-lg bg-surface px-3 py-2 text-sm">
								<div className="min-w-0 flex-1">
									<p className="truncate font-medium">{name(x.exerciseId)}</p>
									<p className="text-xs text-muted-foreground">
										{x.dayName} · done in {x.timesDone} of {x.daySessions} session{x.daySessions === 1 ? "" : "s"}, {x.daySessions} of {x.weeks} weeks
									</p>
								</div>
								<span className="shrink-0 rounded-full bg-status-under/12 px-2 py-0.5 text-[11px] font-medium text-status-under">{CAUSE_LABEL[x.kind]}</span>
								<span className="tabular w-16 shrink-0 text-right text-xs">
									<span className="font-semibold">{fmt(x.actual)}</span> / {fmt(x.planned)}
								</span>
							</li>
						))}
					</ul>
				</Section>
			)}

			{trend && trend.exercises.length > 0 && (
				<Section title="Exercises that trained it" subtitle="Share of its hard sets over the last 12 weeks">
					<ul className="-mx-2 divide-y divide-border/60">
						{trend.exercises.slice(0, 10).map(({ exerciseId, share }) => {
							const p = model.exercises.get(exerciseId);
							return (
								<li key={exerciseId}>
									<button type="button" onClick={() => go({ tab: "exercises", exercise: exerciseId, muscle: null })} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface">
										<div className="min-w-0 flex-1">
											<p className="truncate text-sm font-medium">{name(exerciseId)}</p>
											<div className="mt-1 h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-muted">
												<div className="h-full rounded-full bg-foreground/40" style={{ width: `${share * 100}%` }} />
											</div>
										</div>
										<span className="tabular w-10 shrink-0 text-right text-xs text-muted-foreground">{Math.round(share * 100)}%</span>
										{p && p.recent !== null && <span className="tabular hidden w-16 shrink-0 text-right text-sm font-medium sm:block">{formatScore(p.recent, p.measure, unit)}</span>}
										{p && <TrendBadge trend={p.trend} compact className="w-[6.5rem] justify-center" />}
									</button>
								</li>
							);
						})}
					</ul>
					{c && c.extras.length > 0 && (
						<p className="text-xs text-muted-foreground">
							Not in your routine but logged recently: {c.extras.slice(0, 4).map((e) => `${name(e.exerciseId)} (${fmt(e.sets)}/wk)`).join(", ")}.
						</p>
					)}
				</Section>
			)}
			{trend?.lastTrained && (
				<p className="text-xs text-muted-foreground">Last trained the week of {shortDate(trend.lastTrained, model.today)}.</p>
			)}
		</div>
	);
}
