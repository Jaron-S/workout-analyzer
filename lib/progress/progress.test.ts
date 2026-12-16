import { describe, expect, it } from "vitest";
import { buildCatalog } from "../exercise-catalog";
import type { HevyWorkout } from "../hevy/client";
import type { Routine } from "../types";
import { applyInsightAction } from "./actions";
import { analyzeTraining } from "./analyze";
import { computeTrend, theilSen, type SessionPerformance } from "./exercises";
import { applyHevyEvents, mergeBody, sessionFromHevy } from "./normalize-hevy";
import { bodyweightOn, estimate1RM, hardSets, measureOf } from "./sets";
import type { LoggedExercise, LoggedSet, Session, TrainingLog } from "./types";
import { describeExerciseProgress, describeMuscleProgress, describeTraining, buildProgressSummary } from "./summary";
import { addDays, weekOf, weekRange } from "./weeks";

const catalog = buildCatalog({});
const byId = new Map(catalog.map((e) => [e.id, e]));
const getExercise = (id: string) => byId.get(id);
const idOf = (name: string) => catalog.find((e) => e.name === name)!.id;

const BENCH = idOf("Bench Press (Barbell)");
const CURL = idOf("Bicep Curl (Dumbbell)");
const HIP_THRUST = idOf("Hip Thrust (Barbell)");
const PULL_UP = idOf("Pull Up");
const LATERAL = idOf("Lateral Raise (Dumbbell)");

const set = (weightKg: number | null, reps: number, rpe: number | null = 8, kind: LoggedSet["kind"] = "normal"): LoggedSet => ({
	kind,
	weightKg,
	reps,
	rpe,
	durationS: null,
	distanceM: null,
});

const ex = (exerciseId: string, sets: LoggedSet[]): LoggedExercise => ({ exerciseId, title: getExercise(exerciseId)?.name ?? exerciseId, supersetId: null, notes: null, sets });

let n = 0;
/** A session at noon local time, so week keys don't depend on the time zone. */
const session = (day: string, title: string, exercises: LoggedExercise[], routineId: string | null = null): Session => {
	const start = new Date(`${day}T12:00:00`);
	return {
		id: `s${++n}`,
		source: "hevy",
		start: start.toISOString(),
		end: new Date(start.getTime() + 3600_000).toISOString(),
		title,
		routineId,
		updatedAt: start.toISOString(),
		exercises,
	};
};

describe("sets", () => {
	it("estimates 1RM with reps in reserve", () => {
		expect(estimate1RM(100, 1, 10)).toBe(100);
		expect(estimate1RM(100, 5, 10)).toBeCloseTo(116.67, 1);
		// Two reps in reserve counts like two more reps.
		expect(estimate1RM(100, 5, 8)).toBeCloseTo(estimate1RM(100, 7, 10)!, 6);
		expect(estimate1RM(100, 25, 9)).toBeNull();
		expect(estimate1RM(0, 5, 9)).toBeNull();
	});

	it("counts hard sets by RPE, and drops unlabelled warm-ups", () => {
		expect(hardSets(ex(BENCH, [set(100, 5, 9), set(100, 5, 6.5), set(60, 5, null, "warmup")]))).toHaveLength(1);
		// Without RPE, a light set before the top sets is a warm-up.
		expect(hardSets(ex(BENCH, [set(40, 10, null), set(100, 5, null), set(100, 5, null)]))).toHaveLength(2);
	});

	it("measures bodyweight exercises with body weight", () => {
		expect(measureOf(getExercise(PULL_UP), "Pull Up")).toBe("bodyweight");
		expect(measureOf(getExercise(BENCH), "Bench")).toBe("load");
		const body = [
			{ date: "2026-01-01", weightKg: 80, bodyFatPct: null },
			{ date: "2026-03-01", weightKg: 78, bodyFatPct: null },
		];
		expect(bodyweightOn(body, "2025-12-01")).toBe(80);
		expect(bodyweightOn(body, "2026-02-01")).toBe(80);
		expect(bodyweightOn(body, "2026-04-01")).toBe(78);
	});
});

describe("weeks", () => {
	it("starts weeks on Monday and keeps empty weeks", () => {
		expect(weekOf("2026-12-16")).toBe("2026-12-14");
		expect(weekOf("2026-12-14")).toBe("2026-12-14");
		expect(weekOf("2026-12-13")).toBe("2026-12-07");
		expect(weekRange("2026-11-30", "2026-12-14")).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
	});
});

describe("trends", () => {
	const perf = (date: string, score: number, avgRpe = 8): SessionPerformance => ({
		sessionId: date,
		date,
		score,
		top: { ...set(score, 1), loadKg: score },
		pr: false,
		workingSets: [],
		hardSets: 3,
		volumeKg: 0,
		avgRpe,
	});
	const today = "2026-11-30";
	// Weekly sessions ending a few days before today, unless a start is given.
	const series = (scores: number[], start = addDays(today, -3 - (scores.length - 1) * 7)) => scores.map((s, i) => perf(addDays(start, i * 7), s));

	it("is robust to one odd session", () => {
		expect(theilSen([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 30 }, { x: 4, y: 4 }])).toBe(1);
	});

	it("tags gaining, declining, stalled and steady", () => {
		expect(computeTrend(series([100, 102, 104, 106, 108, 110, 112, 114]), today).tag).toBe("gaining");
		expect(computeTrend(series([114, 112, 110, 108, 106, 104, 102, 100]), today).tag).toBe("declining");
		expect(computeTrend(series([110, 109, 110, 109, 110, 109, 109, 110]), today).tag).toBe("stalled");
		expect(computeTrend(series([100, 101, 100, 101]), today).tag).toBe("steady");
	});

	it("needs four sessions, and notices when an exercise stops", () => {
		expect(computeTrend(series([100, 105, 110]), today).tag).toBe("new");
		expect(computeTrend(series([100, 105, 110, 115], "2026-06-01"), today).tag).toBe("inactive");
	});
});

describe("Hevy sync", () => {
	const workout = (id: string, updated: string): HevyWorkout => ({
		id,
		title: "Push",
		routine_id: null,
		description: "",
		start_time: "2026-12-01T12:00:00+00:00",
		end_time: "2026-12-01T13:00:00+00:00",
		updated_at: updated,
		created_at: updated,
		exercises: [
			{ index: 0, title: "Bench", notes: null, exercise_template_id: BENCH, superset_id: null, sets: [{ index: 0, type: "normal", weight_kg: 100, reps: 5, distance_meters: null, duration_seconds: null, rpe: 9, custom_metric: null }] },
		],
	});

	it("applies updates and deletions from the change feed", () => {
		const log: TrainingLog = { sessions: [sessionFromHevy(workout("a", "2026-12-01")), sessionFromHevy(workout("b", "2026-12-01"))], body: [], syncedAt: null };
		const next = applyHevyEvents(log, [
			{ type: "updated", workout: { ...workout("a", "2026-12-02"), title: "Push (edited)" } },
			{ type: "deleted", id: "b" },
		]);
		expect(next.sessions.map((s) => [s.id, s.title])).toEqual([["hevy:a", "Push (edited)"]]);
	});

	it("merges body measurements by date", () => {
		const merged = mergeBody([{ date: "2026-01-02", weightKg: 80, bodyFatPct: null }], [{ date: "2026-01-01", weightKg: 81, bodyFatPct: 15 }, { date: "2026-01-02", weightKg: 79.5, bodyFatPct: null }]);
		expect(merged.map((b) => [b.date, b.weightKg])).toEqual([["2026-01-01", 81], ["2026-01-02", 79.5]]);
	});
});

describe("analyzeTraining", () => {
	// Two days a week: Upper (bench, curls, laterals) and Lower (hip thrusts).
	// The lifter does Upper every week but Lower only every other week, and
	// skips the curls half the time.
	const routine: Routine = {
		id: "r",
		name: "Test",
		days: [
			{ id: "upper", name: "Upper", exercises: [{ exerciseId: BENCH, sets: 3 }, { exerciseId: LATERAL, sets: 3 }, { exerciseId: CURL, sets: 6 }] },
			{ id: "lower", name: "Lower", exercises: [{ exerciseId: HIP_THRUST, sets: 4 }] },
		],
		hevy: { folderId: 1, dayRoutineIds: { upper: "hevy-upper", lower: "hevy-lower" }, pushedAt: "2026-09-01T00:00:00Z" },
	};
	const today = "2026-12-16";
	const sessions: Session[] = [];
	for (let w = 0; w < 10; w++) {
		const monday = addDays("2026-10-05", w * 7);
		sessions.push(
			session(
				monday,
				"Upper",
				[
					ex(BENCH, [set(100 + w * 2, 6, 9), set(100 + w * 2, 5, 9.5), set(100 + w * 2, 5, 10)]),
					ex(LATERAL, [set(10, 12, 9), set(10, 12, 9), set(10, 11, 9.5)]),
					...(w % 2 === 0 ? [ex(CURL, Array.from({ length: 6 }, () => set(15, 10, 9)))] : []),
				],
				"hevy-upper"
			)
		);
		if (w % 2 === 0) sessions.push(session(addDays(monday, 2), "Lower", [ex(HIP_THRUST, [set(140, 8, 9), set(140, 8, 9), set(140, 8, 9), set(140, 7, 9.5)])], "hevy-lower"));
	}
	const log: TrainingLog = { sessions, body: [], syncedAt: null };
	// C tier aims for maintenance (MV to MEV), which this plan meets on paper.
	const priorities = { C: ["Glutes", "Biceps"] };
	const model = analyzeTraining(log, { routine, priorities, exercises: catalog, getExercise, preferences: {}, today });

	it("tracks e1RM per exercise and flags records", () => {
		const bench = model.exercises.get(BENCH)!;
		expect(bench.sessions).toHaveLength(10);
		expect(bench.trend.tag).toBe("gaining");
		expect(bench.sessions.filter((s) => s.pr)).toHaveLength(9);
		expect(bench.best!.score).toBeCloseTo(118 * (1 + 7 / 30), 1);
	});

	it("counts weekly volume with Setsmith's weightings", () => {
		const week = model.weeks.find((w) => w.week === "2026-10-05")!;
		expect(week.sessions).toBe(2);
		expect(week.muscles.Glutes).toBeGreaterThanOrEqual(4);
		expect(week.muscles.Chest).toBeCloseTo(3, 5);
	});

	it("matches workouts to routine days and measures adherence", () => {
		expect(model.adherence.goal).toBe(2);
		const upper = model.adherence.days.find((d) => d.dayId === "upper")!;
		expect(upper.sessions).toBe(4);
		expect(upper.exercises.find((e) => e.exerciseId === CURL)!.timesDone).toBe(2);
		expect(model.adherence.days.find((d) => d.dayId === "lower")!.sessions).toBe(2);
	});

	it("explains why a priority muscle gets less than planned", () => {
		const glutes = model.checks.find((c) => c.muscle === "Glutes")!;
		expect(glutes.actual).toBeLessThan(glutes.planned);
		expect(glutes.causes[0]).toMatchObject({ kind: "day-missed", exerciseId: HIP_THRUST });
		const insight = model.insights.find((i) => i.id === "under:Glutes")!;
		expect(insight.evidence.join(" ")).toMatch(/Lower was done in 2 of 4 weeks/);
	});

	it("offers a draft that moves a skipped exercise to the start of its day", () => {
		const biceps = model.insights.find((i) => i.id === "under:Biceps");
		expect(biceps?.action).toMatchObject({ kind: "move-first", exerciseId: CURL, dayId: "upper" });
		const result = applyInsightAction(routine, biceps!.action!, getExercise)!;
		expect(result.routine.days[0].exercises[0].exerciseId).toBe(CURL);
		expect(result.changes[0]).toMatch(/moved .* to the start/);
	});

	it("swaps a stalled exercise for another one", () => {
		const action = { kind: "swap" as const, label: "", dayId: "upper", exerciseId: LATERAL, toId: CURL };
		const result = applyInsightAction(routine, action, getExercise)!;
		expect(result.routine.days[0].exercises[1]).toEqual({ exerciseId: CURL, sets: 3 });
	});

	it("summarises training for Claude, in the user's unit", () => {
		const summary = buildProgressSummary(model, routine, "lb", (id) => getExercise(id)?.name ?? id);
		// It goes to Firestore, so it must survive JSON.
		expect(JSON.parse(JSON.stringify(summary))).toEqual(summary);
		expect(summary.exercises[0].inRoutine).toBe(true);
		expect(summary.exercises.find((e) => e.id === BENCH)?.best).toMatch(/lb$/);

		const overview = describeTraining(summary);
		expect(overview).toContain("Planned vs actual");
		expect(overview).toContain(getExercise(BENCH)!.name);
		expect(describeExerciseProgress(summary, "bench")).toContain("Session bests");
		expect(describeMuscleProgress(summary, "Biceps")).toMatch(/planned/);
		expect(describeTraining(null)).toMatch(/connect Hevy/);
	});
});
