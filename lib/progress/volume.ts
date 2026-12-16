// Weekly hard sets per muscle from the log, counted with the same weightings
// the planner uses, so planned and actual volume are directly comparable.

import type { Exercise } from "../types";
import { hardSets, HARD_SET_RPE } from "./sets";
import type { Session } from "./types";
import { sessionDay, weekOf, weekRange } from "./weeks";

export interface WeekVolume {
	week: string;
	sessions: number;
	hardSets: number;
	/** Weighted hard sets per muscle. */
	muscles: Record<string, number>;
	/** Weighted hard sets per muscle per exercise, to explain where volume came from. */
	byExercise: Record<string, Record<string, number>>;
	avgRpe: number | null;
	minutes: number;
}

export interface UnmappedExercise {
	exerciseId: string;
	title: string;
	sets: number;
}

export function weeklyVolume(
	sessions: Session[],
	getExercise: (id: string) => Exercise | undefined,
	today: string,
	rpeThreshold = HARD_SET_RPE
): { weeks: WeekVolume[]; unmapped: UnmappedExercise[] } {
	if (sessions.length === 0) return { weeks: [], unmapped: [] };
	const byWeek = new Map<string, WeekVolume>();
	const rpeSum = new Map<string, [number, number]>();
	for (const w of weekRange(sessionDay(sessions[0].start), weekOf(today))) {
		byWeek.set(w, { week: w, sessions: 0, hardSets: 0, muscles: {}, byExercise: {}, avgRpe: null, minutes: 0 });
	}
	const unmapped = new Map<string, UnmappedExercise>();

	for (const session of sessions) {
		const week = byWeek.get(weekOf(sessionDay(session.start)));
		if (!week) continue;
		week.sessions++;
		const mins = (new Date(session.end).getTime() - new Date(session.start).getTime()) / 60_000;
		if (mins > 0 && mins < 600) week.minutes += mins;
		for (const ex of session.exercises) {
			const hard = hardSets(ex, rpeThreshold);
			if (hard.length === 0) continue;
			week.hardSets += hard.length;
			const r = rpeSum.get(week.week) ?? [0, 0];
			for (const s of hard) if (s.rpe !== null) (r[0] += s.rpe), r[1]++;
			rpeSum.set(week.week, r);
			const exercise = getExercise(ex.exerciseId);
			const weightings = exercise?.muscle_weightings ?? [];
			// Built-in exercises without muscles (cardio, stretches) are meant to count for none.
			if (weightings.length === 0 && (!exercise || exercise.hevyCustom)) {
				const u = unmapped.get(ex.exerciseId) ?? { exerciseId: ex.exerciseId, title: ex.title, sets: 0 };
				u.sets += hard.length;
				unmapped.set(ex.exerciseId, u);
				continue;
			}
			if (weightings.length === 0) continue;
			for (const { muscle, weighting } of weightings) {
				const n = hard.length * weighting;
				week.muscles[muscle] = (week.muscles[muscle] ?? 0) + n;
				const per = (week.byExercise[muscle] ??= {});
				per[ex.exerciseId] = (per[ex.exerciseId] ?? 0) + n;
			}
		}
	}
	for (const [w, [sum, n]] of rpeSum) {
		const week = byWeek.get(w);
		if (week && n) week.avgRpe = sum / n;
	}
	return {
		weeks: [...byWeek.values()],
		unmapped: [...unmapped.values()].sort((a, b) => b.sets - a.sets),
	};
}

/**
 * The weeks to average "actual" volume over: the last `count` complete weeks
 * that had any training, within twice that span. Weeks off (holidays, illness)
 * are left out so they don't hide whether the plan itself is being done;
 * adherence reports them separately.
 */
export function recentTrainingWeeks(weeks: WeekVolume[], today: string, count = 4): WeekVolume[] {
	const current = weekOf(today);
	const complete = weeks.filter((w) => w.week < current);
	const span = complete.slice(-count * 2);
	return span.filter((w) => w.sessions > 0).slice(-count);
}

export function averageMuscles(weeks: WeekVolume[]): Record<string, number> {
	const out: Record<string, number> = {};
	if (weeks.length === 0) return out;
	for (const w of weeks) for (const [m, n] of Object.entries(w.muscles)) out[m] = (out[m] ?? 0) + n;
	for (const m of Object.keys(out)) out[m] /= weeks.length;
	return out;
}
