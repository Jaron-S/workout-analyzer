"use client";

import { formatScore, Section, Segmented, TrendBadge } from "@/components/progress/bits";
import { BodyChart } from "@/components/progress/charts/body-chart";
import { CalendarHeatmap } from "@/components/progress/charts/calendar-heatmap";
import { MuscleHeatmap, orderedMuscles } from "@/components/progress/charts/muscle-heatmap";
import { Sparkline } from "@/components/progress/charts/sparkline";
import { InsightCard } from "@/components/progress/insight-card";
import { Button } from "@/components/ui/button";
import type { AppNav } from "@/hooks/use-app-nav";
import type { ProgressModel } from "@/lib/progress/analyze";
import type { Insight } from "@/lib/progress/insights";
import { formatWeight, hardSets } from "@/lib/progress/sets";
import { addDays, shortDate } from "@/lib/progress/weeks";
import type { PriorityTier, Routine, WeightUnit } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Check, ChevronRight, Flame } from "lucide-react";
import { useMemo, useState } from "react";

interface OverviewProps {
	model: ProgressModel;
	routine: Routine;
	priorities: Partial<Record<PriorityTier, string[]>>;
	unit: WeightUnit;
	go: (next: Partial<AppNav>) => void;
	onInsightAction: (insight: Insight) => void;
}

export function Overview({ model, routine, priorities, unit, go, onInsightAction }: OverviewProps) {
	const [showAll, setShowAll] = useState(false);
	const [heatWeeks, setHeatWeeks] = useState<"12" | "26">("12");
	const insights = showAll ? model.insights : model.insights.slice(0, 3);
	const hardBySession = useMemo(
		() => new Map(model.sessions.map((s) => [s.id, s.exercises.reduce((n, e) => n + hardSets(e).length, 0)])),
		[model.sessions]
	);
	const muscles = useMemo(() => orderedMuscles(priorities, model.weeks), [priorities, model.weeks]);

	return (
		<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
			<div className="min-w-0 space-y-4">
				<ThisWeek model={model} />
				<Section
					title="Insights"
					subtitle={model.insights.length ? "What stands out in your training, and what to do about it" : undefined}
					action={
						model.insights.length > 3 && (
							<Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setShowAll((v) => !v)}>
								{showAll ? "Show fewer" : `All ${model.insights.length}`}
							</Button>
						)
					}
				>
					{insights.length ? (
						<ul className="space-y-2.5">
							{insights.map((i) => (
								<InsightCard key={i.id} insight={i} onAction={onInsightAction} />
							))}
						</ul>
					) : (
						<p className="text-sm text-muted-foreground">Nothing needs your attention. Keep going.</p>
					)}
				</Section>
				<KeyLifts model={model} routine={routine} unit={unit} go={go} />
			</div>

			<div className="min-w-0 space-y-4">
				<Section
					title="Weekly volume by muscle"
					subtitle="Hard sets each week against each muscle's landmarks"
					action={
						<Segmented
							value={heatWeeks}
							onChange={setHeatWeeks}
							options={[
								{ value: "12", label: "12 wk" },
								{ value: "26", label: "26 wk" },
							]}
						/>
					}
				>
					<MuscleHeatmap
						weeks={model.weeks.slice(-Number(heatWeeks))}
						priorities={priorities}
						muscles={muscles}
						today={model.today}
						onSelect={(muscle) => go({ tab: "muscles", muscle, exercise: null })}
					/>
				</Section>
				<Section title="Consistency" subtitle={model.adherence.goal ? `Your routine has ${model.adherence.goal} days a week` : undefined}>
					<CalendarHeatmap sessions={model.sessions} today={model.today} hardSetsBySession={hardBySession} onSelectDay={() => go({ tab: "history", muscle: null, exercise: null })} />
					<WeekStrip model={model} />
				</Section>
				<BodyCard model={model} unit={unit} />
			</div>
		</div>
	);
}

function ThisWeek({ model }: { model: ProgressModel }) {
	const { thisWeek, goal, streak } = model.adherence;
	const done = thisWeek.days.filter((d) => d.doneOn).length;
	const pct = thisWeek.plannedSets ? Math.min(100, (thisWeek.hardSets / thisWeek.plannedSets) * 100) : 0;
	return (
		<Section
			title="This week"
			subtitle={`Week of ${shortDate(thisWeek.week, model.today)}`}
			action={
				streak > 0 && (
					<span className="inline-flex items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 text-xs font-medium text-brand-text">
						<Flame className="h-3.5 w-3.5" />
						{streak} week{streak === 1 ? "" : "s"} on target
					</span>
				)
			}
		>
			<div className="flex items-end gap-6">
				<div>
					<div className="text-3xl font-semibold tracking-tight">
						{thisWeek.sessions}
						<span className="text-lg font-normal text-muted-foreground"> / {goal}</span>
					</div>
					<div className="text-xs text-muted-foreground">workouts</div>
				</div>
				<div className="min-w-0 flex-1 space-y-1.5 pb-1">
					<div className="flex justify-between text-xs text-muted-foreground">
						<span>Hard sets</span>
						<span className="tabular">
							<span className="font-medium text-foreground">{thisWeek.hardSets}</span> of {thisWeek.plannedSets} planned
						</span>
					</div>
					<div className="h-2 overflow-hidden rounded-full bg-muted">
						<div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
					</div>
				</div>
			</div>
			{thisWeek.days.length > 0 && (
				<ul className="grid gap-1.5 sm:grid-cols-2">
					{thisWeek.days.map((d) => (
						<li
							key={d.dayId}
							className={cn(
								"flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm",
								d.doneOn ? "bg-status-optimal/10" : "bg-surface text-muted-foreground"
							)}
						>
							<span
								className={cn(
									"flex h-4 w-4 shrink-0 items-center justify-center rounded-full",
									d.doneOn ? "bg-status-optimal text-white" : "ring-1 ring-inset ring-border"
								)}
							>
								{d.doneOn && <Check className="h-3 w-3" strokeWidth={3} />}
							</span>
							<span className="truncate">{d.name}</span>
							{d.doneOn && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{shortDate(d.doneOn, model.today)}</span>}
						</li>
					))}
				</ul>
			)}
			{done < thisWeek.days.length && thisWeek.extra > 0 && (
				<p className="text-xs text-muted-foreground">
					Plus {thisWeek.extra} workout{thisWeek.extra === 1 ? "" : "s"} that didn&apos;t match a routine day.
				</p>
			)}
		</Section>
	);
}

/** The last 12 weeks' workout counts against the goal. */
function WeekStrip({ model }: { model: ProgressModel }) {
	const { weeks, goal } = model.adherence;
	const recent = weeks.slice(-12);
	if (!goal) return null;
	const max = Math.max(goal, ...recent.map((w) => w.sessions));
	return (
		<div className="space-y-1.5">
			<div className="flex h-12 items-end gap-[3px]" role="img" aria-label="Workouts per week, last 12 weeks">
				{recent.map((w) => (
					<div key={w.week} className="flex h-full flex-1 flex-col justify-end" title={`Week of ${shortDate(w.week, model.today)}: ${w.sessions} of ${goal}`}>
						<div
							className={cn("rounded-t-[3px]", w.met ? "bg-status-optimal" : w.sessions ? "bg-muted-foreground/45" : "bg-muted")}
							style={{ height: `${Math.max(6, (w.sessions / max) * 100)}%` }}
						/>
					</div>
				))}
			</div>
			<div className="flex justify-between text-[11px] text-muted-foreground">
				<span>12 weeks ago</span>
				<span className="inline-flex items-center gap-1">
					<span className="h-2 w-2 rounded-[2px] bg-status-optimal" /> {goal}+ workouts
				</span>
				<span>This week</span>
			</div>
		</div>
	);
}

function KeyLifts({ model, routine, unit, go }: { model: ProgressModel; routine: Routine; unit: WeightUnit; go: (next: Partial<AppNav>) => void }) {
	const ids = useMemo(() => {
		const inRoutine = [...new Set(routine.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)))];
		const scored = (id: string) => (model.exercises.get(id)?.sessions.length ?? 0) > 0;
		const pick = inRoutine.filter(scored);
		const fallback = model.exerciseOrder.filter((id) => scored(id) && !pick.includes(id));
		return [...pick, ...fallback].slice(0, 8);
	}, [model, routine]);

	return (
		<Section
			title="Your lifts"
			subtitle="Exercises in your routine, best recent set as an estimated 1RM"
			action={
				<Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => go({ tab: "exercises", exercise: null, muscle: null })}>
					All exercises <ChevronRight className="h-3.5 w-3.5" />
				</Button>
			}
		>
			<ul className="-mx-2 divide-y divide-border/60">
				{ids.map((id) => {
					const p = model.exercises.get(id)!;
					return (
						<li key={id}>
							<button
								type="button"
								onClick={() => go({ tab: "exercises", exercise: id, muscle: null })}
								className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface"
							>
								<div className="min-w-0 flex-1">
									<p className="truncate text-sm font-medium">{p.name}</p>
									<p className="text-xs text-muted-foreground">Last {shortDate(p.lastDate, model.today)}</p>
								</div>
								<Sparkline values={p.sessions.slice(-12).map((s) => s.score)} label={`${p.name} trend`} />
								<div className="w-16 shrink-0 text-right">
									<div className="tabular text-sm font-semibold">{p.recent !== null ? formatScore(p.recent, p.measure, unit) : "–"}</div>
								</div>
								<TrendBadge trend={p.trend} compact className="hidden w-[6.5rem] justify-center sm:inline-flex" />
							</button>
						</li>
					);
				})}
			</ul>
		</Section>
	);
}

function BodyCard({ model, unit }: { model: ProgressModel; unit: WeightUnit }) {
	const { body } = model;
	if (!body.latest) return null;
	const latestWeight = [...body.points].reverse().find((p) => p.weightKg !== null);
	const latestFat = [...body.points].reverse().find((p) => p.bodyFatPct !== null);
	const rate = body.kgPer4Weeks;
	return (
		<Section
			title="Body weight"
			subtitle={
				body.phase
					? `${body.phase === "gaining" ? "Gaining" : body.phase === "losing" ? "Losing" : "Holding steady"}${rate !== null ? `: ${rate > 0 ? "+" : ""}${formatWeight(Math.abs(rate) < 0.05 ? 0 : rate, unit)} a month` : ""}`
					: "From your Hevy measurements"
			}
			action={
				<div className="text-right">
					{latestWeight && <div className="tabular text-lg font-semibold">{formatWeight(latestWeight.weightKg!, unit)}</div>}
					<div className="tabular text-xs text-muted-foreground">
						{latestWeight && shortDate(latestWeight.date, model.today)}
						{latestFat && ` · ${latestFat.bodyFatPct}% body fat`}
					</div>
				</div>
			}
		>
			<BodyChart body={body} unit={unit} from={addDays(model.today, -365)} today={model.today} />
		</Section>
	);
}
