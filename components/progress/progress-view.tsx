"use client";

import { ExercisesList, ExerciseDetail } from "@/components/progress/exercises";
import { History } from "@/components/progress/history";
import { MuscleDetail, MusclesList } from "@/components/progress/muscles";
import { Overview } from "@/components/progress/overview";
import { MuscleWeightingsDialog } from "@/components/muscle-weightings-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { AppNav, ProgressTab } from "@/hooks/use-app-nav";
import { useHydrated } from "@/hooks/use-hydrated";
import { useExercises } from "@/lib/exercise-context";
import { useProgress } from "@/lib/progress-context";
import { applyInsightAction, type ActionResult } from "@/lib/progress/actions";
import type { Insight } from "@/lib/progress/insights";
import type { PriorityTier, Routine } from "@/lib/types";
import { useTrainingLog } from "@/lib/training-log-context";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { AlertCircle, LineChart, Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";

const TABS: { value: ProgressTab; label: string }[] = [
	{ value: "overview", label: "Overview" },
	{ value: "muscles", label: "Muscles" },
	{ value: "exercises", label: "Exercises" },
	{ value: "history", label: "History" },
];

interface ProgressViewProps {
	nav: AppNav;
	go: (next: Partial<AppNav>) => void;
	routine: Routine;
	priorities: Partial<Record<PriorityTier, string[]>>;
	/** Shows a routine change for review in the builder. */
	onDraft: (result: ActionResult) => void;
	onConnect: () => void;
}

export function ProgressView({ nav, go, routine, priorities, onDraft, onConnect }: ProgressViewProps) {
	const { model, unit } = useProgress();
	const { status, connected, log } = useTrainingLog();
	const { getExercise } = useExercises();
	const [weightingsFor, setWeightingsFor] = useState<string | null>(null);
	const weightingsExercise = weightingsFor ? getExercise(weightingsFor) : undefined;
	// The Hevy key and the log live in this browser, so the server can't render them.
	const hydrated = useHydrated();
	if (!hydrated) return null;

	const onInsightAction = (insight: Insight) => {
		const a = insight.action;
		if (!a) return;
		if (a.kind === "open-muscle") return go({ tab: "muscles", muscle: a.muscle, exercise: null });
		if (a.kind === "open-exercise") return go({ tab: "exercises", exercise: a.exerciseId, muscle: null });
		if (a.kind === "fix-weightings") return setWeightingsFor(a.exerciseId);
		const result = applyInsightAction(routine, a, getExercise);
		if (result) onDraft(result);
	};

	let body: React.ReactNode;
	if (!connected && log.sessions.length === 0) body = <ConnectCard onConnect={onConnect} />;
	else if (!model) body = <FirstSync />;
	else if (nav.tab === "overview") body = <Overview model={model} routine={routine} priorities={priorities} unit={unit} go={go} onInsightAction={onInsightAction} />;
	else if (nav.tab === "muscles")
		body = nav.muscle ? (
			<MuscleDetail model={model} priorities={priorities} unit={unit} go={go} muscle={nav.muscle} />
		) : (
			<MusclesList model={model} priorities={priorities} unit={unit} go={go} />
		);
	else if (nav.tab === "exercises")
		body = nav.exercise ? (
			<ExerciseDetail model={model} routine={routine} unit={unit} go={go} exerciseId={nav.exercise} />
		) : (
			<ExercisesList model={model} routine={routine} unit={unit} go={go} />
		);
	else body = <History model={model} routine={routine} unit={unit} go={go} />;

	return (
		<div className="mx-auto w-full max-w-6xl space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<nav className="flex gap-1 overflow-x-auto" aria-label="Progress sections">
					{TABS.map((t) => (
						<button
							key={t.value}
							type="button"
							onClick={() => go({ tab: t.value, muscle: null, exercise: null })}
							aria-current={nav.tab === t.value ? "page" : undefined}
							className={cn(
								"rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
								nav.tab === t.value ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground"
							)}
						>
							{t.label}
						</button>
					))}
				</nav>
				{(connected || log.sessions.length > 0) && <SyncStatus />}
			</div>
			<div className={cn("transition-opacity", status === "syncing" && model && "opacity-90")}>{body}</div>
			{weightingsExercise && (
				<MuscleWeightingsDialog exercise={weightingsExercise} open={Boolean(weightingsFor)} onOpenChange={(open) => !open && setWeightingsFor(null)} />
			)}
		</div>
	);
}

function SyncStatus() {
	const { status, progress, error, sync, log, connected } = useTrainingLog();
	const syncing = status === "syncing";
	return (
		<div className="flex items-center gap-2 text-xs text-muted-foreground">
			{status === "error" ? (
				<span className="inline-flex items-center gap-1 text-status-under" title={error ?? undefined}>
					<AlertCircle className="h-3.5 w-3.5" /> Sync failed
				</span>
			) : syncing ? (
				<span className="tabular">
					Syncing with Hevy{progress?.total ? ` · ${progress.done} of ${progress.total}` : "…"}
				</span>
			) : log.syncedAt ? (
				<span>Synced {formatDistanceToNow(new Date(log.syncedAt), { addSuffix: true })}</span>
			) : null}
			{connected && (
				<Button variant="ghost" size="sm" className="h-7 w-7 px-0" onClick={() => sync()} disabled={syncing} aria-label="Sync with Hevy" title="Sync with Hevy">
					{syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
				</Button>
			)}
		</div>
	);
}

function ConnectCard({ onConnect }: { onConnect: () => void }) {
	return (
		<Card className="mx-auto max-w-xl items-center gap-4 p-8 text-center">
			<div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-brand-text">
				<LineChart className="h-6 w-6" />
			</div>
			<div className="space-y-1.5">
				<h2 className="text-lg font-semibold">See how your training is going</h2>
				<p className="text-sm text-muted-foreground">
					Connect Hevy and Setsmith reads your workout history: strength trends for every lift, weekly sets per muscle against your plan, consistency, body
					weight, and what to change in your routine. All of it, as far back as you&apos;ve logged.
				</p>
			</div>
			<Button onClick={onConnect}>Connect Hevy</Button>
			<p className="text-xs text-muted-foreground">Needs a Hevy Pro API key. Your workouts are stored on this device.</p>
		</Card>
	);
}

function FirstSync() {
	const { status, progress, error, sync } = useTrainingLog();
	if (status === "error") {
		return (
			<Card className="mx-auto max-w-xl items-center gap-3 p-8 text-center">
				<AlertCircle className="h-6 w-6 text-status-under" />
				<p className="text-sm">Couldn&apos;t load your workouts from Hevy: {error}</p>
				<Button variant="outline" onClick={() => sync()}>
					Try again
				</Button>
			</Card>
		);
	}
	const pct = progress?.total ? (progress.done / progress.total) * 100 : 5;
	return (
		<Card className="mx-auto max-w-xl items-center gap-4 p-8 text-center">
			<Loader2 className="h-6 w-6 animate-spin text-brand-text" />
			<div className="space-y-1">
				<p className="font-medium">{status === "syncing" ? "Reading your workouts from Hevy" : "No workouts yet"}</p>
				<p className="text-sm text-muted-foreground">
					{status === "syncing"
						? progress?.total
							? `Page ${progress.done} of ${progress.total}. The first sync takes a moment; after that only changes are fetched.`
							: "Starting…"
						: "Log a workout in Hevy and it shows up here."}
				</p>
			</div>
			{status === "syncing" && (
				<div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted">
					<div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
				</div>
			)}
		</Card>
	);
}
