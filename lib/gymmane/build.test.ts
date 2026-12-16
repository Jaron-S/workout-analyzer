import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildCatalog } from "../exercise-catalog";
import { DEFAULT_TRAINING_DEFAULTS } from "../training-defaults";
import type { Exercise, Routine } from "../types";
import {
	buildGymManeExport,
	gymmaneExerciseId,
	gymmaneFileName,
	gymmaneZip,
	toGymManeCustomExercise,
} from "./build";

const catalog = new Map(buildCatalog({}).map((e) => [e.id, e]));
const getExercise = (id: string) => catalog.get(id);

const BENCH = "79D0BB3A"; // Bench Press (Barbell) -> GymMane EIeI8Vf
const LATERAL = "422B08F1"; // Lateral Raise (Dumbbell): isolation
const PLANK = "C6C9B8A0"; // Plank: timed
const WRIST = "1006DF48"; // Seated Palms Up Wrist Curl: no GymMane match
const AT = new Date("2026-12-16T14:41:08.586Z");

const routine = (overrides: Partial<Routine> = {}): Routine => ({
	id: "r1",
	name: "Upper/Lower",
	days: [
		{ id: "d1", name: "Upper", exercises: [{ exerciseId: BENCH, sets: 3 }, { exerciseId: LATERAL, sets: 2, notes: " slow " }] },
		{ id: "d2", name: "Lower", exercises: [{ exerciseId: WRIST, sets: 3, reps: { min: 15, max: 20 } }] },
	],
	...overrides,
});

const build = (r: Routine) => buildGymManeExport(r, getExercise, DEFAULT_TRAINING_DEFAULTS, AT);

describe("gymmaneFileName", () => {
	it("follows GymMane's sync file pattern, in UTC", () => {
		expect(gymmaneFileName(AT)).toBe("gymmane-auto-setsmith-2026-12-16-144108.zip");
	});
});

describe("buildGymManeExport", () => {
	it("makes one GymMane routine per day, grouped under the routine's name", () => {
		const { state, summary } = build(routine());
		expect(state.routines.map((r) => [r.id, r.n, r.g])).toEqual([
			["setsmith-r1-d1", "Upper", "Upper/Lower"],
			["setsmith-r1-d2", "Lower", "Upper/Lower"],
		]);
		expect(summary.days).toEqual(["Upper", "Lower"]);
	});

	it("maps exercises to GymMane's catalogue and carries sets, rest, rep ranges and notes", () => {
		const upper = build(routine()).state.routines[0];
		const bench = gymmaneExerciseId(BENCH);
		expect(bench).toBe("EIeI8Vf");
		expect(upper.ex[0]).toBe(bench);
		expect(upper.s![bench]).toBe(3);
		expect(upper.r![bench]).toBe(DEFAULT_TRAINING_DEFAULTS.restSeconds.compound);
		const { min, max } = DEFAULT_TRAINING_DEFAULTS.reps.compound;
		expect(upper.p![bench]).toEqual([{ r: min, rm: max }, { r: min, rm: max }, { r: min, rm: max }]);
		expect(upper.notes).toEqual({ [upper.ex[1]]: "slow" });
	});

	it("sends exercises GymMane lacks as custom exercises", () => {
		const { state, summary } = build(routine());
		expect(state.routines[1].ex).toEqual(["setsmith-1006DF48"]);
		expect(state.custom).toEqual([
			expect.objectContaining({ id: "setsmith-1006DF48", n: "Seated Palms Up Wrist Curl", p: "forearm", e: "Dumbbell" }),
		]);
		expect(summary.custom).toEqual(["Seated Palms Up Wrist Curl"]);
		expect(state.routines[1].p!["setsmith-1006DF48"][0]).toEqual({ r: 15, rm: 20 });
	});

	it("plans timed exercises in seconds", () => {
		const r = routine({ days: [{ id: "d1", name: "Core", exercises: [{ exerciseId: PLANK, sets: 2 }] }] });
		const core = build(r).state.routines[0];
		expect(core.p![core.ex[0]]).toEqual([{ sec: 60 }, { sec: 60 }]);
	});

	it("gives a repeated exercise its own slot", () => {
		const r = routine({
			days: [{ id: "d1", name: "Upper", exercises: [{ exerciseId: BENCH, sets: 3 }, { exerciseId: BENCH, sets: 2 }] }],
		});
		const upper = build(r).state.routines[0];
		expect(upper.ex).toEqual(["EIeI8Vf", "EIeI8Vf#2"]);
		expect(upper.s).toEqual({ EIeI8Vf: 3, "EIeI8Vf#2": 2 });
	});

	it("skips empty days and archives days removed since the last push", () => {
		const r = routine({
			days: [{ id: "d1", name: "Upper", exercises: [{ exerciseId: BENCH, sets: 3 }] }, { id: "d3", name: "Rest", exercises: [] }],
			gymmane: { days: { d1: "Upper", d2: "Lower" }, pushedAt: "2026-12-01T00:00:00.000Z" },
		});
		const { state, summary, link } = build(r);
		expect(summary.skipped).toEqual(["Rest"]);
		expect(summary.archived).toEqual(["Lower"]);
		expect(state.routines.find((x) => x.id === "setsmith-r1-d2")).toEqual({
			id: "setsmith-r1-d2",
			n: "Lower",
			ex: [],
			g: "Upper/Lower",
			a: true,
		});
		expect(link).toEqual({ days: { d1: "Upper" }, pushedAt: AT.toISOString() });
	});

	it("stamps every routine and custom exercise in the ledger so they win over older copies", () => {
		const { ledger, state } = build(routine());
		const keys = [
			...state.routines.map((r) => `.routines\u001f#id:${r.id}`),
			...state.custom!.map((c) => `.custom\u001f#id:${c.id}`),
		];
		expect(Object.keys(ledger.s).sort()).toEqual(keys.sort());
		expect(new Set(Object.values(ledger.s))).toEqual(new Set([AT.getTime()]));
	});
});

describe("toGymManeCustomExercise", () => {
	it("uses the strongest muscle as primary and marks cardio and timed exercises", () => {
		const ex: Exercise = {
			id: "c1",
			name: "Sled Push",
			type: "distance_duration",
			equipment: "other",
			muscle_weightings: [
				{ muscle: "Glutes", weighting: 0.6 },
				{ muscle: "Quads", weighting: 1 },
				{ muscle: "Calves", weighting: 0.3 },
			],
		};
		expect(toGymManeCustomExercise(ex)).toEqual({
			id: "setsmith-c1",
			n: "Sled Push",
			p: "quads",
			s: ["glutes"],
			e: "Other",
			d: "Beginner",
			k: "cardio",
		});
	});
});

describe("gymmaneZip", () => {
	it("holds gymmane.json and sync.json", () => {
		const exp = build(routine());
		const files = unzipSync(gymmaneZip(exp));
		expect(Object.keys(files).sort()).toEqual(["gymmane.json", "sync.json"]);
		expect(JSON.parse(strFromU8(files["gymmane.json"]))).toEqual(exp.state);
		expect(JSON.parse(strFromU8(files["sync.json"]))).toEqual(exp.ledger);
	});
});
