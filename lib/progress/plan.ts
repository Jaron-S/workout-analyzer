// The log against the routine: which planned day each workout was, whether
// the week's sessions happened, and why a muscle got less than planned.

import volumeLandmarks from "@/data/volume-landmarks.json";
import { analyzePriorities } from "../priority-analysis";
import type { Exercise, MuscleVolume, PriorityTier, Routine, VolumeLandmarks } from "../types";
import { hardSets, HARD_SET_RPE, isWorking } from "./sets";
import type { Session } from "./types";
import { averageMuscles, recentTrainingWeeks, type WeekVolume } from "./volume";
import { sessionDay, weekOf } from "./weeks";

const LANDMARKS = volumeLandmarks as VolumeLandmarks;

type GetExercise = (id: string) => Exercise | undefined;
type Priorities = Partial<Record<PriorityTier, string[]>>;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Finds the routine day a workout was: by the Hevy routine it came from, else by name. */
export function dayMatcher(routine: Routine): (session: Session) => string | null {
	const byHevy = new Map(Object.entries(routine.hevy?.dayRoutineIds ?? {}).map(([dayId, hevyId]) => [hevyId, dayId]));
	const byName = new Map(routine.days.map((d) => [norm(d.name), d.id]));
	return (session) => (session.routineId && byHevy.get(session.routineId)) || byName.get(norm(session.title)) || null;
}

/** The routine's planned weekly sets per muscle, and where they come from. */
export function plannedVolume(routine: Routine, getExercise: GetExercise) {
	const muscles: Record<string, number> = {};
	const contributions: { dayId: string; exerciseId: string; muscle: string; sets: number }[] = [];
	for (const day of routine.days)
		for (const ex of day.exercises)
			for (const { muscle, weighting } of getExercise(ex.exerciseId)?.muscle_weightings ?? []) {
				const n = ex.sets * weighting;
				muscles[muscle] = (muscles[muscle] ?? 0) + n;
				contributions.push({ dayId: day.id, exerciseId: ex.exerciseId, muscle, sets: n });
			}
	return { muscles, contributions };
}

export interface DayAdherence {
	dayId: string;
	dayName: string;
	plannedSets: number;
	/** Workouts matched to this day in the window. */
	sessions: number;
	/** Training weeks in the window. */
	weeks: number;
	exercises: {
		exerciseId: string;
		plannedSets: number;
		/** Sessions of this day that included it. */
		timesDone: number;
		/** Average hard sets when it was done. */
		avgHardSets: number;
		/** Average working sets (hard or not) when it was done. */
		avgWorkingSets: number;
	}[];
}

export interface WeekAdherence {
	week: string;
	sessions: number;
	met: boolean;
}

export interface Adherence {
	/** Sessions a week the routine calls for. */
	goal: number;
	/** Recent weeks, oldest first, ending with the current week. */
	weeks: WeekAdherence[];
	/** Weeks in a row meeting the goal, counting this week once it's met. */
	streak: number;
	thisWeek: {
		week: string;
		sessions: number;
		hardSets: number;
		plannedSets: number;
		days: { dayId: string; name: string; doneOn: string | null }[];
		/** Workouts this week that matched no routine day. */
		extra: number;
	};
	days: DayAdherence[];
	/** The weeks the day and muscle checks average over. */
	windowWeeks: string[];
}

export type CauseKind = "day-missed" | "skipped" | "fewer-sets" | "easy-sets";

export interface Cause {
	kind: CauseKind;
	dayId: string;
	dayName: string;
	exerciseId: string;
	/** Weekly sets this exercise was planned to give the muscle. */
	planned: number;
	/** What it gave on average. */
	actual: number;
	timesDone: number;
	daySessions: number;
	weeks: number;
}

export interface PlanCheck {
	muscle: string;
	tier?: PriorityTier;
	planned: number;
	/** Average weekly hard sets over the window. */
	actual: number;
	targetMin?: number;
	targetMax?: number;
	/** Biggest shortfalls first. */
	causes: Cause[];
	/** Exercises outside the plan that added volume, sets a week. */
	extras: { exerciseId: string; sets: number }[];
}

export function analyzePlan(
	routine: Routine,
	priorities: Priorities,
	sessions: Session[],
	weeks: WeekVolume[],
	getExercise: GetExercise,
	today: string,
	rpeThreshold = HARD_SET_RPE
): { adherence: Adherence; checks: PlanCheck[] } {
	const match = dayMatcher(routine);
	const plannedDays = routine.days.filter((d) => d.exercises.length > 0);
	const goal = plannedDays.length;
	const currentWeek = weekOf(today);

	// Weeks since the routine was last pushed, if that leaves any; else the recent training weeks.
	let window = recentTrainingWeeks(weeks, today, 4);
	const pushedAt = routine.versions?.at(-1)?.pushedAt ?? routine.hevy?.pushedAt;
	if (pushedAt) {
		const since = weekOf(sessionDay(pushedAt));
		const after = window.filter((w) => w.week >= since);
		if (after.length > 0) window = after;
	}
	const windowSet = new Set(window.map((w) => w.week));

	// Per day: which planned exercises got done, and how many hard sets.
	const dayStats = new Map(plannedDays.map((d) => [d.id, { sessions: 0, done: new Map<string, { times: number; sets: number; working: number }>() }]));
	for (const s of sessions) {
		if (!windowSet.has(weekOf(sessionDay(s.start)))) continue;
		const dayId = match(s);
		const stats = dayId ? dayStats.get(dayId) : undefined;
		if (!stats) continue;
		stats.sessions++;
		const seen = new Set<string>();
		for (const ex of s.exercises) {
			const d = stats.done.get(ex.exerciseId) ?? { times: 0, sets: 0, working: 0 };
			if (!seen.has(ex.exerciseId)) d.times++;
			seen.add(ex.exerciseId);
			d.sets += hardSets(ex, rpeThreshold).length;
			d.working += ex.sets.filter(isWorking).length;
			stats.done.set(ex.exerciseId, d);
		}
	}

	const days: DayAdherence[] = plannedDays.map((day) => {
		const stats = dayStats.get(day.id)!;
		return {
			dayId: day.id,
			dayName: day.name,
			plannedSets: day.exercises.reduce((n, e) => n + e.sets, 0),
			sessions: stats.sessions,
			weeks: window.length,
			exercises: day.exercises.map((e) => {
				const d = stats.done.get(e.exerciseId);
				return { exerciseId: e.exerciseId, plannedSets: e.sets, timesDone: d?.times ?? 0, avgHardSets: d && d.times ? d.sets / d.times : 0, avgWorkingSets: d && d.times ? d.working / d.times : 0 };
			}),
		};
	});

	// Weekly sessions against the goal, and the streak.
	const recent = weeks.slice(-26);
	const weekRows: WeekAdherence[] = recent.map((w) => ({ week: w.week, sessions: w.sessions, met: goal > 0 && w.sessions >= goal }));
	let streak = 0;
	for (let i = weekRows.length - 1; i >= 0; i--) {
		const row = weekRows[i];
		if (row.week === currentWeek && !row.met) continue;
		if (!row.met) break;
		streak++;
	}

	const thisWeekSessions = sessions.filter((s) => weekOf(sessionDay(s.start)) === currentWeek);
	const doneOn = new Map<string, string>();
	let extra = 0;
	for (const s of thisWeekSessions) {
		const dayId = match(s);
		if (dayId && !doneOn.has(dayId)) doneOn.set(dayId, sessionDay(s.start));
		else extra++;
	}
	const currentVolume = weeks.find((w) => w.week === currentWeek);

	const adherence: Adherence = {
		goal,
		weeks: weekRows,
		streak,
		thisWeek: {
			week: currentWeek,
			sessions: thisWeekSessions.length,
			hardSets: currentVolume?.hardSets ?? 0,
			plannedSets: days.reduce((n, d) => n + d.plannedSets, 0),
			days: plannedDays.map((d) => ({ dayId: d.id, name: d.name, doneOn: doneOn.get(d.id) ?? null })),
			extra,
		},
		days,
		windowWeeks: window.map((w) => w.week),
	};

	// Planned vs actual per muscle.
	const planned = plannedVolume(routine, getExercise);
	const actual = averageMuscles(window);
	const plannedList: MuscleVolume[] = Object.entries(planned.muscles).map(([muscle, totalSets]) => ({ muscle, totalSets, frequency: 0, sessionVolumes: [] }));
	const targets = new Map(analyzePriorities(plannedList, priorities).map((r) => [r.muscle, r]));
	const dayById = new Map(days.map((d) => [d.dayId, d]));
	const plannedIds = new Set(routine.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)));

	const muscles = new Set([...Object.keys(planned.muscles), ...Object.keys(actual), ...targets.keys()]);
	const checks: PlanCheck[] = [];
	for (const muscle of muscles) {
		if (!LANDMARKS[muscle]) continue;
		const t = targets.get(muscle);
		const perExercise = new Map<string, number>();
		for (const w of window) for (const [id, n] of Object.entries(w.byExercise[muscle] ?? {})) perExercise.set(id, (perExercise.get(id) ?? 0) + n / window.length);

		const causes: Cause[] = [];
		for (const c of planned.contributions) {
			if (c.muscle !== muscle) continue;
			const day = dayById.get(c.dayId);
			if (!day) continue;
			const ex = day.exercises.find((e) => e.exerciseId === c.exerciseId)!;
			// The exercise's actual volume, split across the days that plan it.
			const sharing = planned.contributions.filter((o) => o.muscle === muscle && o.exerciseId === c.exerciseId);
			const share = c.sets / sharing.reduce((n, o) => n + o.sets, 0);
			const got = (perExercise.get(c.exerciseId) ?? 0) * share;
			if (got >= c.sets * 0.8) continue;
			// Blame whichever step lost the most: the day, the exercise within it, or its sets.
			const dayRate = window.length ? Math.min(1, day.sessions / window.length) : 0;
			const doneRate = day.sessions ? ex.timesDone / day.sessions : 0;
			const setRate = ex.timesDone ? Math.min(1, ex.avgHardSets / ex.plannedSets) : 1;
			const worst = Math.min(dayRate, doneRate, setRate);
			const kind: CauseKind =
				worst === dayRate ? "day-missed" : worst === doneRate ? "skipped" : ex.avgWorkingSets >= ex.plannedSets * 0.8 ? "easy-sets" : "fewer-sets";
			causes.push({ kind, dayId: day.dayId, dayName: day.dayName, exerciseId: c.exerciseId, planned: c.sets, actual: got, timesDone: ex.timesDone, daySessions: day.sessions, weeks: window.length });
		}
		causes.sort((a, b) => b.planned - b.actual - (a.planned - a.actual));
		const extras = [...perExercise]
			.filter(([id, n]) => !plannedIds.has(id) && n >= 0.5)
			.map(([exerciseId, sets]) => ({ exerciseId, sets }))
			.sort((a, b) => b.sets - a.sets);
		checks.push({
			muscle,
			tier: t?.tier,
			planned: planned.muscles[muscle] ?? 0,
			actual: actual[muscle] ?? 0,
			targetMin: t?.targetMin,
			targetMax: t?.targetMax,
			causes,
			extras,
		});
	}
	return { adherence, checks };
}
