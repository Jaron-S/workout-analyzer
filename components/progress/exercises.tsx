"use client";

import { BackButton, formatScore, formatSet, scoreLabel, Section, Segmented, Stat, TrendBadge } from "@/components/progress/bits";
import { E1rmChart } from "@/components/progress/charts/e1rm-chart";
import { Sparkline } from "@/components/progress/charts/sparkline";
import { ExerciseTierBadge } from "@/components/status";
import { Input } from "@/components/ui/input";
import type { AppNav } from "@/hooks/use-app-nav";
import { useExercises } from "@/lib/exercise-context";
import type { ProgressModel } from "@/lib/progress/analyze";
import type { ExerciseProgress } from "@/lib/progress/exercises";
import { formatWeight } from "@/lib/progress/sets";
import { addDays, shortDate } from "@/lib/progress/weeks";
import type { Routine, WeightUnit } from "@/lib/types";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";

interface Props {
	model: ProgressModel;
	routine: Routine;
	unit: WeightUnit;
	go: (next: Partial<AppNav>) => void;
}

type Filter = "routine" | "attention" | "all";

export function ExercisesList({ model, routine, unit, go }: Props) {
	const [query, setQuery] = useState("");
	const inRoutine = useMemo(() => new Set(routine.days.flatMap((d) => d.exercises.map((e) => e.exerciseId))), [routine]);
	const [filter, setFilter] = useState<Filter>(() => (model.exerciseOrder.some((id) => inRoutine.has(id)) ? "routine" : "all"));

	const rows = useMemo(() => {
		const q = query.trim().toLowerCase();
		return model.exerciseOrder
			.map((id) => model.exercises.get(id)!)
			.filter((p) => {
				if (q) return p.name.toLowerCase().includes(q);
				if (filter === "routine") return inRoutine.has(p.exerciseId);
				if (filter === "attention") return p.trend.tag === "stalled" || p.trend.tag === "declining";
				return true;
			});
	}, [model, query, filter, inRoutine]);

	return (
		<Section
			title="Exercises"
			subtitle={`${model.exercises.size} exercises logged since ${shortDate(model.totals.firstDate!, model.today)}`}
			action={
				<Segmented
					value={filter}
					onChange={setFilter}
					options={[
						{ value: "routine", label: "In routine" },
						{ value: "attention", label: "Stalled" },
						{ value: "all", label: "All" },
					]}
				/>
			}
		>
			<div className="relative">
				<Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
				<Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search everything you've logged" className="pl-8" />
			</div>
			{rows.length === 0 ? (
				<p className="py-6 text-center text-sm text-muted-foreground">{filter === "attention" && !query ? "Nothing stalled or declining. Nice." : "No exercises match."}</p>
			) : (
				<ul className="-mx-2 divide-y divide-border/60">
					{rows.map((p) => (
						<li key={p.exerciseId}>
							<button type="button" onClick={() => go({ exercise: p.exerciseId })} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface">
								<div className="min-w-0 flex-1">
									<p className="truncate text-sm font-medium">{p.name}</p>
									<p className="text-xs text-muted-foreground">
										{p.timesLogged} session{p.timesLogged === 1 ? "" : "s"} · last {shortDate(p.lastDate, model.today)}
									</p>
								</div>
								<Sparkline values={p.sessions.slice(-12).map((s) => s.score)} className="hidden sm:block" />
								<span className="tabular w-16 shrink-0 text-right text-sm font-semibold">{p.recent !== null ? formatScore(p.recent, p.measure, unit) : "–"}</span>
								<TrendBadge trend={p.trend} compact className="w-[6.5rem] justify-center" />
							</button>
						</li>
					))}
				</ul>
			)}
		</Section>
	);
}

type Range = "3m" | "6m" | "1y" | "all";
const RANGE_DAYS: Record<Range, number | null> = { "3m": 91, "6m": 182, "1y": 365, all: null };

export function ExerciseDetail({ model, routine, unit, go, exerciseId }: Props & { exerciseId: string }) {
	const { getExercise, rankings } = useExercises();
	const p = model.exercises.get(exerciseId);
	const [range, setRange] = useState<Range>("1y");
	if (!p) {
		return (
			<div className="space-y-4">
				<BackButton onClick={() => go({ exercise: null })} label="Exercises" />
				<p className="text-sm text-muted-foreground">This exercise isn&apos;t in your training log.</p>
			</div>
		);
	}
	const exercise = getExercise(exerciseId);
	const primary = exercise?.muscle_weightings[0]?.muscle;
	const rank = (primary && rankings.forMuscle(exerciseId, primary)) || rankings.best(exerciseId);
	const days = routine.days.filter((d) => d.exercises.some((e) => e.exerciseId === exerciseId));
	const from = RANGE_DAYS[range] ? addDays(model.today, -RANGE_DAYS[range]!) : null;
	const isWeight = p.measure === "load" || p.measure === "bodyweight" || p.measure === "assisted";
	const prCount = p.sessions.filter((s) => s.pr).length;

	return (
		<div className="space-y-4">
			<BackButton onClick={() => go({ exercise: null })} label="Exercises" />
			<div className="space-y-1">
				<div className="flex flex-wrap items-center gap-2">
					{rank && <ExerciseTierBadge tier={rank.tier} muscle={rank.muscle} />}
					<h2 className="text-xl font-semibold tracking-tight">{p.name}</h2>
					<TrendBadge trend={p.trend} />
				</div>
				<p className="text-sm text-muted-foreground">
					{days.length ? `In ${days.map((d) => d.name).join(" and ")}` : "Not in your routine"} · {p.trend.evidence}
				</p>
			</div>

			<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
				<Stat label={`${scoreLabel(p.measure)}, recent`} value={p.recent !== null ? formatScore(p.recent, p.measure, unit) : "–"} sub="best of the last 3 sessions" />
				<Stat label="All-time best" value={p.best ? formatScore(p.best.score, p.measure, unit) : "–"} sub={p.best ? shortDate(p.best.date, model.today) : undefined} tone="brand" />
				<Stat label="Of your best" value={p.ofPeak !== null ? `${Math.round(p.ofPeak * 100)}%` : "–"} tone={p.ofPeak !== null && p.ofPeak >= 0.995 ? "good" : undefined} />
				<Stat label="Sessions" value={p.timesLogged} sub={`${prCount} record${prCount === 1 ? "" : "s"} · since ${shortDate(p.firstDate, model.today)}`} />
			</div>

			<Section
				title={isWeight ? "Estimated 1RM" : scoreLabel(p.measure)}
				subtitle={
					isWeight
						? `Each dot is a session's best set, adjusted for reps in reserve${p.measure !== "load" ? " and including body weight" : ""}. Amber dots are records; the line is the best of the last three sessions.`
						: "Each dot is a session's best set; amber dots are records."
				}
				action={
					<Segmented
						value={range}
						onChange={setRange}
						options={[
							{ value: "3m", label: "3M" },
							{ value: "6m", label: "6M" },
							{ value: "1y", label: "1Y" },
							{ value: "all", label: "All" },
						]}
					/>
				}
			>
				<E1rmChart progress={p} from={from} unit={unit} layoffs={model.layoffs} today={model.today} />
			</Section>

			<div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
				{isWeight && p.repMaxes.length > 0 && <RepMaxes progress={p} unit={unit} today={model.today} />}
				<RecentSessions progress={p} unit={unit} today={model.today} />
			</div>
		</div>
	);
}

function RepMaxes({ progress, unit, today }: { progress: ExerciseProgress; unit: WeightUnit; today: string }) {
	const best = Math.max(...progress.repMaxes.map((r) => r.loadKg));
	return (
		<Section title="Rep records" subtitle={`Heaviest ${progress.measure === "load" ? "weight" : "load (with body weight)"} for each number of reps`}>
			<table className="w-full text-sm">
				<thead>
					<tr className="text-left text-xs text-muted-foreground">
						<th className="pb-1 font-normal">Reps</th>
						<th className="pb-1 font-normal">Load</th>
						<th className="pb-1 text-right font-normal">When</th>
					</tr>
				</thead>
				<tbody>
					{progress.repMaxes.map((r) => (
						<tr key={r.reps} className="border-t border-border/60">
							<td className="tabular py-1.5 font-medium">{r.reps}</td>
							<td className="py-1.5">
								<div className="flex items-center gap-2">
									<div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted sm:w-24">
										<div className="h-full rounded-full bg-primary/70" style={{ width: `${(r.loadKg / best) * 100}%` }} />
									</div>
									<span className="tabular">{formatWeight(r.loadKg, unit)}</span>
									{r.rpe !== null && <span className="tabular text-xs text-muted-foreground">@ {r.rpe}</span>}
								</div>
							</td>
							<td className="tabular py-1.5 text-right text-xs text-muted-foreground">{shortDate(r.date, today)}</td>
						</tr>
					))}
				</tbody>
			</table>
		</Section>
	);
}

function RecentSessions({ progress, unit, today }: { progress: ExerciseProgress; unit: WeightUnit; today: string }) {
	const [all, setAll] = useState(false);
	const sessions = [...progress.sessions].reverse();
	const shown = all ? sessions : sessions.slice(0, 8);
	return (
		<Section
			title="Sessions"
			subtitle="Working sets as logged: weight × reps @ RPE"
			action={
				sessions.length > 8 && (
					<button type="button" onClick={() => setAll((v) => !v)} className="text-xs text-muted-foreground hover:text-foreground">
						{all ? "Fewer" : `All ${sessions.length}`}
					</button>
				)
			}
		>
			<ul className="divide-y divide-border/60">
				{shown.map((s) => (
					<li key={s.sessionId} className="flex items-baseline gap-3 py-2 text-sm">
						<span className="w-20 shrink-0 text-xs text-muted-foreground">{shortDate(s.date, today)}</span>
						<span className="tabular min-w-0 flex-1 text-xs leading-relaxed">{s.workingSets.map((x) => formatSet(x, unit, progress.measure)).join(" · ")}</span>
						<span className="tabular shrink-0 text-right text-sm font-medium">
							{s.pr && <span className="mr-1 text-xs text-brand-text">PR</span>}
							{formatScore(s.score, progress.measure, unit)}
						</span>
					</li>
				))}
			</ul>
		</Section>
	);
}
