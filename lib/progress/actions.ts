// Turns an insight's action into a routine change, reviewed as a draft.

import type { Exercise, Routine } from "../types";
import type { InsightAction } from "./insights";

export interface ActionResult {
	routine: Routine;
	changes: string[];
}

/** Null for actions that open a view instead of changing the routine. */
export function applyInsightAction(
	routine: Routine,
	action: InsightAction,
	getExercise: (id: string) => Exercise | undefined
): ActionResult | null {
	const name = (id: string) => getExercise(id)?.name ?? "exercise";
	if (action.kind === "move-first") {
		const day = routine.days.find((d) => d.id === action.dayId);
		const index = day?.exercises.findIndex((e) => e.exerciseId === action.exerciseId) ?? -1;
		if (!day || index <= 0) return null;
		const exercises = [...day.exercises];
		const [moved] = exercises.splice(index, 1);
		exercises.unshift(moved);
		return {
			routine: { ...routine, days: routine.days.map((d) => (d.id === day.id ? { ...d, exercises } : d)) },
			changes: [`${day.name}: moved ${name(action.exerciseId)} to the start`],
		};
	}
	if (action.kind === "swap") {
		const day = routine.days.find((d) => d.id === action.dayId);
		if (!day || !day.exercises.some((e) => e.exerciseId === action.exerciseId)) return null;
		return {
			routine: {
				...routine,
				days: routine.days.map((d) =>
					d.id === day.id
						? {
								...d,
								// Keeps sets; reps, rest and notes belonged to the old exercise.
								exercises: d.exercises.map((e) => (e.exerciseId === action.exerciseId ? { exerciseId: action.toId, sets: e.sets } : e)),
							}
						: d
				),
			},
			changes: [`${day.name}: replaced ${name(action.exerciseId)} with ${name(action.toId)}`],
		};
	}
	return null;
}
