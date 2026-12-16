import gymmaneMap from "@/data/gymmane-exercise-map.json";
import { strToU8, zipSync } from "fflate";
import { isTimed, resolveTargets } from "../training-defaults";
import type { Exercise, GymManeLink, Routine, TrainingDefaults } from "../types";

/**
 * GymMane has no network access by design, so SetSmith never talks to it. Instead it
 * writes a file into GymMane's sync folder, the way GymMane's own phone, watch and
 * server share data: `gymmane-auto-<device>-<UTC stamp>.zip` holding a partial
 * `gymmane.json` and a `sync.json` ledger. GymMane merges each device's newest file:
 * routines and custom exercises are merged one by one by ID, anything the file leaves
 * out is kept as it is, and the ledger's per-item timestamps make these items win over
 * older copies.
 */
export const GYMMANE_DEVICE = "setsmith";
const FILE_PREFIX = `gymmane-auto-${GYMMANE_DEVICE}-`;
const ID_PREFIX = "setsmith-";
// GymMane's ledger path separator: `.routines` + SEP + `#id:<id>`.
const SEP = "\u001f";

const MAP: Record<string, string> = gymmaneMap.map;

type GetExercise = (id: string) => Exercise | undefined;

/** A set as GymMane plans it: reps or a rep range, or seconds for a timed set. */
interface GymManePlannedSet {
	r?: number;
	rm?: number;
	sec?: number;
}

export interface GymManeRoutine {
	id: string;
	n: string;
	ex: string[];
	s?: Record<string, number>;
	r?: Record<string, number>;
	p?: Record<string, GymManePlannedSet[]>;
	notes?: Record<string, string>;
	g?: string;
	a?: boolean;
}

export interface GymManeCustomExercise {
	id: string;
	n: string;
	p: string;
	s?: string[];
	e: string;
	d: string;
	k?: "time" | "cardio";
}

export interface GymManeExport {
	fileName: string;
	state: { routines: GymManeRoutine[]; custom?: GymManeCustomExercise[] };
	ledger: { v: 1; s: Record<string, number>; g: Record<string, number> };
	/** What to remember on the routine once the file is saved. */
	link: GymManeLink;
	summary: {
		days: string[];
		/** Days pushed before and since removed: archived in GymMane. */
		archived: string[];
		/** Days with no exercises, which are not sent. */
		skipped: string[];
		/** Exercises GymMane's catalogue has no match for, sent as custom exercises. */
		custom: string[];
	};
}

export const gymmaneRoutineId = (routineId: string, dayId: string) =>
	`${ID_PREFIX}${routineId}-${dayId}`;

/** GymMane's exercise for a SetSmith exercise, or the ID of the custom exercise standing in for it. */
export const gymmaneExerciseId = (exerciseId: string) => MAP[exerciseId] ?? `${ID_PREFIX}${exerciseId}`;

export const isMappedToGymMane = (exerciseId: string) => exerciseId in MAP;

// SetSmith muscle -> GymMane primary muscle.
const MUSCLES: Record<string, string> = {
	Chest: "chest",
	Lats: "back",
	"Middle Back": "back",
	Quads: "quads",
	Hamstrings: "hamstrings",
	Glutes: "glutes",
	"Side Delts": "shoulders",
	"Front Delts": "shoulders",
	"Rear Delts": "shoulders",
	Biceps: "biceps",
	Triceps: "triceps",
	Calves: "calves",
	Forearms: "forearm",
	Abs: "abdomen",
	Traps: "trapezius",
	Adductors: "quads",
	"Lower Back": "lowerback",
	Abductors: "glutes",
	Neck: "trapezius",
};

// Hevy equipment -> GymMane equipment.
const EQUIPMENT: Record<string, string> = {
	barbell: "Barbell",
	dumbbell: "Dumbbell",
	kettlebell: "Kettlebell",
	machine: "Machine",
	none: "Bodyweight",
	resistance_band: "Band",
	suspension: "Rings",
	plate: "Weighted",
	other: "Other",
};

const CARDIO_TYPES = new Set(["distance_duration", "floors_duration", "steps_duration"]);

export function toGymManeCustomExercise(exercise: Exercise): GymManeCustomExercise {
	const muscles = [...exercise.muscle_weightings]
		.sort((a, b) => b.weighting - a.weighting)
		.map((w) => ({ muscle: MUSCLES[w.muscle], weighting: w.weighting }))
		.filter((w): w is { muscle: string; weighting: number } => Boolean(w.muscle));
	const primary = muscles[0]?.muscle ?? "abdomen";
	const secondary = [
		...new Set(muscles.filter((w) => w.weighting >= 0.5 && w.muscle !== primary).map((w) => w.muscle)),
	];
	const kind = exercise.type && CARDIO_TYPES.has(exercise.type) ? "cardio" : isTimed(exercise) ? "time" : undefined;
	return {
		id: `${ID_PREFIX}${exercise.id}`,
		n: exercise.name,
		p: primary,
		...(secondary.length ? { s: secondary } : {}),
		e: EQUIPMENT[exercise.equipment ?? ""] ?? "Other",
		d: "Beginner",
		...(kind ? { k: kind } : {}),
	};
}

const two = (n: number) => String(n).padStart(2, "0");

/** GymMane's sync file name for a moment, in UTC: gymmane-auto-setsmith-2026-12-16-144108.zip */
export function gymmaneFileName(at: Date): string {
	const d = `${at.getUTCFullYear()}-${two(at.getUTCMonth() + 1)}-${two(at.getUTCDate())}`;
	const t = `${two(at.getUTCHours())}${two(at.getUTCMinutes())}${two(at.getUTCSeconds())}`;
	return `${FILE_PREFIX}${d}-${t}.zip`;
}

export function buildGymManeExport(
	routine: Routine,
	getExercise: GetExercise,
	defaults: TrainingDefaults,
	at: Date = new Date()
): GymManeExport {
	const routines: GymManeRoutine[] = [];
	const custom = new Map<string, GymManeCustomExercise>();
	const days: string[] = [];
	const skipped: string[] = [];
	const linkDays: Record<string, string> = {};

	for (const day of routine.days) {
		if (day.exercises.length === 0) {
			skipped.push(day.name);
			continue;
		}
		const out: GymManeRoutine = { id: gymmaneRoutineId(routine.id, day.id), n: day.name, ex: [], s: {}, r: {}, p: {}, g: routine.name };
		const notes: Record<string, string> = {};
		for (const item of day.exercises) {
			const exercise = getExercise(item.exerciseId);
			const base = gymmaneExerciseId(item.exerciseId);
			if (!isMappedToGymMane(item.exerciseId) && exercise && !custom.has(base)) {
				custom.set(base, toGymManeCustomExercise(exercise));
			}
			// GymMane keeps a repeated exercise in its own slot: id, id#2, id#3...
			let slot = base;
			for (let n = 2; out.ex.includes(slot); n++) slot = `${base}#${n}`;
			const targets = resolveTargets(item, exercise, defaults);
			const planned: GymManePlannedSet = targets.durationSeconds
				? { sec: targets.durationSeconds }
				: targets.reps
					? targets.reps.min === targets.reps.max
						? { r: targets.reps.min }
						: { r: targets.reps.min, rm: targets.reps.max }
					: {};
			out.ex.push(slot);
			out.s![slot] = item.sets;
			out.r![slot] = targets.restSeconds;
			out.p![slot] = Array.from({ length: item.sets }, () => ({ ...planned }));
			const note = item.notes?.trim();
			if (note) notes[slot] = note;
		}
		if (Object.keys(notes).length) out.notes = notes;
		routines.push(out);
		days.push(day.name);
		linkDays[day.id] = day.name;
	}

	// Days pushed before but gone now are archived, not deleted: GymMane versions before
	// 2.9.0 cannot sync a deletion, so a deleted routine would come back from the phone.
	const archived: string[] = [];
	for (const [dayId, name] of Object.entries(routine.gymmane?.days ?? {})) {
		if (dayId in linkDays) continue;
		routines.push({ id: gymmaneRoutineId(routine.id, dayId), n: name, ex: [], g: routine.name, a: true });
		archived.push(name);
	}

	const stamp = at.getTime();
	const ledger: GymManeExport["ledger"] = { v: 1, s: {}, g: {} };
	for (const r of routines) ledger.s[`.routines${SEP}#id:${r.id}`] = stamp;
	for (const c of custom.values()) ledger.s[`.custom${SEP}#id:${c.id}`] = stamp;

	return {
		fileName: gymmaneFileName(at),
		state: { routines, ...(custom.size ? { custom: [...custom.values()] } : {}) },
		ledger,
		link: { days: linkDays, pushedAt: at.toISOString() },
		summary: { days, archived, skipped, custom: [...custom.values()].map((c) => c.n) },
	};
}

/** The sync file's bytes. */
export function gymmaneZip(exp: GymManeExport): Uint8Array {
	return zipSync({
		"gymmane.json": strToU8(JSON.stringify(exp.state)),
		"sync.json": strToU8(JSON.stringify(exp.ledger)),
	});
}
