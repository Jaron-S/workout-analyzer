// The training log: what was actually lifted, from any source, in one shape.
// Everything in lib/progress reads only this, never a source's own format.

export type SetKind = "warmup" | "normal" | "failure" | "dropset";

export interface LoggedSet {
	kind: SetKind;
	weightKg: number | null;
	reps: number | null;
	/** 6 to 10 as logged; null when not logged. */
	rpe: number | null;
	durationS: number | null;
	distanceM: number | null;
}

export interface LoggedExercise {
	/** Hevy exercise template ID, the same ID routines use. */
	exerciseId: string;
	/** As it was named in the log, for exercises Setsmith doesn't know. */
	title: string;
	supersetId: number | null;
	notes: string | null;
	sets: LoggedSet[];
}

export interface Session {
	id: string;
	source: "hevy";
	/** ISO timestamps. */
	start: string;
	end: string;
	title: string;
	/** The source routine this workout was started from (a Hevy routine ID). */
	routineId: string | null;
	updatedAt: string;
	exercises: LoggedExercise[];
}

export interface BodyMetric {
	/** YYYY-MM-DD */
	date: string;
	weightKg: number | null;
	bodyFatPct: number | null;
}

export interface TrainingLog {
	/** Oldest first. */
	sessions: Session[];
	/** Oldest first. */
	body: BodyMetric[];
	/** When the last successful sync started, so the next one asks for changes since. */
	syncedAt: string | null;
}

export const EMPTY_LOG: TrainingLog = { sessions: [], body: [], syncedAt: null };
