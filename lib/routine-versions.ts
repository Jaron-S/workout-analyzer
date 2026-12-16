// Each push snapshots the routine, so Progress can tell which version of the
// plan a workout belonged to and compare training blocks.

import type { Routine, RoutineVersion } from "./types";

const MAX_VERSIONS = 30;

const sameDays = (a: RoutineVersion["days"], b: RoutineVersion["days"]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Adds a snapshot of the routine as pushed now. Pushing the same days again
 * changes nothing, so a block starts when that version was first pushed.
 */
export function withPushedVersion(routine: Routine, target: RoutineVersion["target"], at = new Date().toISOString()): Routine {
	const versions = routine.versions ?? [];
	const last = versions[versions.length - 1];
	const version: RoutineVersion = { pushedAt: at, target, name: routine.name, days: routine.days };
	if (last && last.target === target && sameDays(last.days, routine.days)) {
		return routine;
	}
	return { ...routine, versions: [...versions, version].slice(-MAX_VERSIONS) };
}
