import type { HevyBodyMeasurement, HevyWorkout, HevyWorkoutEvent } from "../hevy/client";
import type { BodyMetric, LoggedSet, Session, TrainingLog } from "./types";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function sessionFromHevy(w: HevyWorkout): Session {
	return {
		id: `hevy:${w.id}`,
		source: "hevy",
		start: w.start_time,
		end: w.end_time,
		title: w.title,
		routineId: w.routine_id || null,
		updatedAt: w.updated_at,
		exercises: [...w.exercises]
			.sort((a, b) => a.index - b.index)
			.map((e) => ({
				exerciseId: e.exercise_template_id,
				title: e.title,
				supersetId: e.superset_id ?? null,
				notes: e.notes || null,
				sets: [...e.sets]
					.sort((a, b) => a.index - b.index)
					.map(
						(s): LoggedSet => ({
							kind: s.type === "warmup" || s.type === "failure" || s.type === "dropset" ? s.type : "normal",
							weightKg: num(s.weight_kg),
							reps: num(s.reps),
							rpe: num(s.rpe),
							durationS: num(s.duration_seconds),
							distanceM: num(s.distance_meters),
						})
					),
			})),
	};
}

export function bodyFromHevy(m: HevyBodyMeasurement): BodyMetric {
	return { date: m.date, weightKg: num(m.weight_kg), bodyFatPct: num(m.fat_percent) };
}

const byStart = (a: Session, b: Session) => a.start.localeCompare(b.start);

/** Adds or replaces sessions by ID and keeps the log in date order. */
export function upsertSessions(sessions: Session[], incoming: Session[]): Session[] {
	const map = new Map(sessions.map((s) => [s.id, s]));
	for (const s of incoming) {
		const old = map.get(s.id);
		if (!old || old.updatedAt <= s.updatedAt) map.set(s.id, s);
	}
	return [...map.values()].sort(byStart);
}

/** Applies Hevy's change feed: updated workouts replace, deleted ones go. */
export function applyHevyEvents(log: TrainingLog, events: HevyWorkoutEvent[]): TrainingLog {
	const updated: Session[] = [];
	const deleted = new Set<string>();
	for (const e of events) {
		if (e.type === "updated" && e.workout) updated.push(sessionFromHevy(e.workout));
		else if (e.type === "deleted") {
			// Documented as { id }; tolerate the workout being nested like updates.
			const id = (e as { id?: string }).id ?? (e as unknown as { workout?: { id?: string } }).workout?.id;
			if (id) deleted.add(`hevy:${id}`);
		}
	}
	const kept = log.sessions.filter((s) => !deleted.has(s.id));
	return { ...log, sessions: upsertSessions(kept, updated.filter((s) => !deleted.has(s.id))) };
}

/** Merges measurements by date; a later copy of the same day wins. */
export function mergeBody(body: BodyMetric[], incoming: BodyMetric[]): BodyMetric[] {
	const map = new Map(body.map((b) => [b.date, b]));
	for (const b of incoming) map.set(b.date, { ...map.get(b.date), ...b });
	return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}
