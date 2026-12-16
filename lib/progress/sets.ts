// Which logged sets count, and how strong each one was.

import type { Exercise, WeightUnit } from "../types";
import type { BodyMetric, LoggedExercise, LoggedSet } from "./types";

/** RPE at or above this makes a set "hard": within about 3 reps of failure. */
export const HARD_SET_RPE = 7;
/** Above this many reps the e1RM formula stops meaning much. */
export const MAX_E1RM_REPS = 20;

const KG_PER_LB = 0.45359237;

export const toUnit = (kg: number, unit: WeightUnit) => (unit === "lb" ? kg / KG_PER_LB : kg);
export const fromUnit = (value: number, unit: WeightUnit) => (unit === "lb" ? value * KG_PER_LB : value);

/** A weight for display: whole numbers above 20, else to the nearest 0.5. */
export function formatWeight(kg: number, unit: WeightUnit, withUnit = true): string {
	const v = toUnit(kg, unit);
	const rounded = v >= 20 ? Math.round(v) : Math.round(v * 2) / 2;
	return withUnit ? `${rounded} ${unit}` : String(rounded);
}

/** How the exercise is measured, from its Hevy type. */
export type Measure = "load" | "bodyweight" | "assisted" | "reps" | "duration" | "distance";

/**
 * Bodyweight exercises lift a share of the body: a pull-up nearly all of it,
 * a push-up about two thirds. Exercises not listed are tracked by reps.
 */
const BODYWEIGHT_SHARE: [RegExp, number][] = [
	[/muscle ?up|pull ?up|chin ?up/i, 1],
	[/dip/i, 0.9],
	[/inverted row|ring row|australian/i, 0.6],
	[/push ?up|press ?up/i, 0.65],
	[/pistol|single leg squat/i, 0.85],
	[/nordic/i, 0.6],
];

export function bodyweightShare(title: string): number | null {
	for (const [re, share] of BODYWEIGHT_SHARE) if (re.test(title)) return share;
	return null;
}

export function measureOf(exercise: Pick<Exercise, "type" | "name"> | undefined, title: string): Measure {
	switch (exercise?.type) {
		case "weight_reps":
		case "short_distance_weight":
			return "load";
		case "bodyweight_weighted":
			return "bodyweight";
		case "bodyweight_assisted":
			return "assisted";
		case "reps_only":
			return bodyweightShare(exercise.name ?? title) !== null ? "bodyweight" : "reps";
		case "duration":
		case "weight_duration":
		case "floors_duration":
		case "steps_duration":
			return "duration";
		case "distance_duration":
			return "distance";
		default:
			return "load";
	}
}

export const isWorking = (s: LoggedSet) =>
	s.kind !== "warmup" && ((s.reps ?? 0) > 0 || (s.durationS ?? 0) > 0 || (s.distanceM ?? 0) > 0);

/**
 * Hard sets of one logged exercise. Logged RPE decides when there is one.
 * Without RPE, a set well under the session's top weight is treated as an
 * unlabelled warm-up.
 */
export function hardSets(ex: LoggedExercise, rpeThreshold = HARD_SET_RPE): LoggedSet[] {
	const working = ex.sets.filter(isWorking);
	const top = Math.max(0, ...working.map((s) => s.weightKg ?? 0));
	return working.filter((s) => {
		if (s.rpe !== null) return s.rpe >= rpeThreshold;
		if (top > 0 && (s.weightKg ?? 0) > 0 && (s.weightKg ?? 0) < top * 0.5) return false;
		return true;
	});
}

/** Body weight on a day: the nearest earlier measurement, else the first later one. */
export function bodyweightOn(body: BodyMetric[], date: string): number | null {
	let before: number | null = null;
	for (const b of body) {
		if (b.weightKg === null) continue;
		if (b.date <= date) before = b.weightKg;
		else return before ?? b.weightKg;
	}
	return before;
}

/**
 * Estimated one-rep max, adjusted for reps left in the tank:
 * load × (1 + (reps + RIR) / 30), where RIR = 10 − RPE. A logged single
 * at RPE 10 is the max itself. Without RPE the set is assumed to be to failure.
 */
export function estimate1RM(loadKg: number, reps: number, rpe: number | null): number | null {
	if (!(loadKg > 0) || !(reps >= 1) || reps > MAX_E1RM_REPS) return null;
	const rir = rpe === null ? 0 : Math.min(5, Math.max(0, 10 - rpe));
	if (reps === 1 && rir === 0) return loadKg;
	return loadKg * (1 + (reps + rir) / 30);
}

/** The load a set moved, counting body weight where the exercise uses it. */
export function effectiveLoad(s: LoggedSet, measure: Measure, title: string, bodyweightKg: number | null): number | null {
	const added = s.weightKg ?? 0;
	if (measure === "load") return s.weightKg;
	if (measure === "bodyweight" || measure === "assisted") {
		if (bodyweightKg === null) return null;
		const body = bodyweightKg * (bodyweightShare(title) ?? 1);
		return measure === "assisted" ? Math.max(0, body - added) : body + added;
	}
	return null;
}

/** A set's performance in the exercise's own measure: e1RM, reps, seconds or metres. */
export function setScore(s: LoggedSet, measure: Measure, title: string, bodyweightKg: number | null): number | null {
	switch (measure) {
		case "reps":
			return s.reps;
		case "duration":
			return s.durationS;
		case "distance":
			return s.distanceM;
		default: {
			const load = effectiveLoad(s, measure, title, bodyweightKg);
			return load === null || s.reps === null ? null : estimate1RM(load, s.reps, s.rpe);
		}
	}
}
