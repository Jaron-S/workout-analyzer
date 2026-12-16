// Everything the Progress views show, computed once from the log, the
// routine and the user's settings.

import type { Exercise, ExercisePreferences, PriorityTier, Routine } from "../types";
import { computeExerciseProgress, type ExerciseProgress } from "./exercises";
import { buildInsights, type Insight } from "./insights";
import { analyzePlan, type Adherence, type PlanCheck } from "./plan";
import { HARD_SET_RPE } from "./sets";
import type { BodyMetric, Session, TrainingLog } from "./types";
import { weeklyVolume, type UnmappedExercise, type WeekVolume } from "./volume";
import { addDays, daysBetween, sessionDay } from "./weeks";

export interface AnalyzeContext {
	routine: Routine;
	priorities: Partial<Record<PriorityTier, string[]>>;
	exercises: Exercise[];
	getExercise: (id: string) => Exercise | undefined;
	preferences: ExercisePreferences;
	/** YYYY-MM-DD, local. */
	today: string;
	rpeThreshold?: number;
}

export interface MuscleTrend {
	muscle: string;
	/** Set-weighted average of its exercises' monthly change, %. */
	pctPer4Weeks: number | null;
	/** Exercises that train it, most volume first, with each one's share of the last 12 weeks' sets. */
	exercises: { exerciseId: string; share: number }[];
	lastTrained: string | null;
}

export interface BodyTrend {
	points: (BodyMetric & { smoothedKg: number | null })[];
	latest: BodyMetric | null;
	/** kg per 4 weeks over the last 8 weeks of entries. */
	kgPer4Weeks: number | null;
	phase: "gaining" | "losing" | "maintaining" | null;
}

export interface Layoff {
	from: string;
	to: string;
	days: number;
}

export interface ProgressModel {
	today: string;
	sessions: Session[];
	weeks: WeekVolume[];
	exercises: Map<string, ExerciseProgress>;
	/** Exercise IDs, most recently trained first. */
	exerciseOrder: string[];
	muscles: Map<string, MuscleTrend>;
	adherence: Adherence;
	checks: PlanCheck[];
	body: BodyTrend;
	unmapped: UnmappedExercise[];
	layoffs: Layoff[];
	insights: Insight[];
	totals: { sessions: number; hardSets: number; firstDate: string | null; lastDate: string | null };
}

export function analyzeTraining(log: TrainingLog, ctx: AnalyzeContext): ProgressModel {
	const rpe = ctx.rpeThreshold ?? HARD_SET_RPE;
	const { sessions, body } = log;
	const { weeks, unmapped } = weeklyVolume(sessions, ctx.getExercise, ctx.today, rpe);

	const ids = new Set<string>();
	for (const s of sessions) for (const e of s.exercises) ids.add(e.exerciseId);
	const exercises = new Map<string, ExerciseProgress>();
	for (const id of ids) {
		const p = computeExerciseProgress(id, sessions, body, ctx.getExercise, ctx.today, rpe);
		if (p) exercises.set(id, p);
	}
	const exerciseOrder = [...exercises.values()]
		.sort((a, b) => b.lastDate.localeCompare(a.lastDate) || b.timesLogged - a.timesLogged)
		.map((e) => e.exerciseId);

	const { adherence, checks } = analyzePlan(ctx.routine, ctx.priorities, sessions, weeks, ctx.getExercise, ctx.today, rpe);
	const muscles = muscleTrends(weeks, exercises, ctx.today);
	const bodyTrend = analyzeBody(body);
	const layoffs = findLayoffs(sessions);

	const model: ProgressModel = {
		today: ctx.today,
		sessions,
		weeks,
		exercises,
		exerciseOrder,
		muscles,
		adherence,
		checks,
		body: bodyTrend,
		unmapped,
		layoffs,
		insights: [],
		totals: {
			sessions: sessions.length,
			hardSets: weeks.reduce((n, w) => n + w.hardSets, 0),
			firstDate: sessions[0] ? sessionDay(sessions[0].start) : null,
			lastDate: sessions.length ? sessionDay(sessions[sessions.length - 1].start) : null,
		},
	};
	model.insights = buildInsights(model, ctx);
	return model;
}

function muscleTrends(weeks: WeekVolume[], exercises: Map<string, ExerciseProgress>, today: string): Map<string, MuscleTrend> {
	const recent = weeks.slice(-12);
	const perMuscle = new Map<string, Map<string, number>>();
	for (const w of recent)
		for (const [muscle, per] of Object.entries(w.byExercise)) {
			const m = perMuscle.get(muscle) ?? new Map<string, number>();
			for (const [id, n] of Object.entries(per)) m.set(id, (m.get(id) ?? 0) + n);
			perMuscle.set(muscle, m);
		}
	const lastTrained = new Map<string, string>();
	for (const w of weeks) for (const m of Object.keys(w.muscles)) lastTrained.set(m, w.week);

	const out = new Map<string, MuscleTrend>();
	for (const [muscle, per] of perMuscle) {
		const total = [...per.values()].reduce((a, b) => a + b, 0);
		const list = [...per].map(([exerciseId, n]) => ({ exerciseId, share: total ? n / total : 0 })).sort((a, b) => b.share - a.share);
		let weighted = 0;
		let weight = 0;
		for (const { exerciseId, share } of list) {
			const t = exercises.get(exerciseId)?.trend;
			if (t?.pctPer4Weeks == null || t.tag === "inactive" || t.tag === "new") continue;
			weighted += t.pctPer4Weeks * share;
			weight += share;
		}
		out.set(muscle, {
			muscle,
			pctPer4Weeks: weight >= 0.3 ? weighted / weight : null,
			exercises: list,
			lastTrained: lastTrained.get(muscle) ?? null,
		});
	}
	void today;
	return out;
}

export function analyzeBody(body: BodyMetric[]): BodyTrend {
	const withWeight = body.filter((b) => b.weightKg !== null);
	let ema: number | null = null;
	let prevDate: string | null = null;
	const points = body.map((b) => {
		if (b.weightKg !== null) {
			// Time-aware smoothing: a long gap trusts the new reading more.
			const gap = prevDate ? daysBetween(prevDate, b.date) : 0;
			const alpha = ema === null ? 1 : Math.min(1, 0.25 + gap / 60);
			ema = ema === null ? b.weightKg : ema + alpha * (b.weightKg - ema);
			prevDate = b.date;
		}
		return { ...b, smoothedKg: b.weightKg !== null ? ema : null };
	});
	const latest = body.length ? body[body.length - 1] : null;
	let kgPer4Weeks: number | null = null;
	const last = withWeight[withWeight.length - 1];
	if (last) {
		const from = addDays(last.date, -56);
		const recent = points.filter((p) => p.date >= from && p.smoothedKg !== null);
		if (recent.length >= 3) {
			const days = daysBetween(recent[0].date, recent[recent.length - 1].date);
			if (days >= 14) kgPer4Weeks = ((recent[recent.length - 1].smoothedKg! - recent[0].smoothedKg!) / days) * 28;
		}
	}
	const phase = kgPer4Weeks === null ? null : kgPer4Weeks > 0.4 ? "gaining" : kgPer4Weeks < -0.4 ? "losing" : "maintaining";
	return { points, latest, kgPer4Weeks, phase };
}

/** Gaps of three weeks or more between workouts. */
export function findLayoffs(sessions: Session[]): Layoff[] {
	const out: Layoff[] = [];
	for (let i = 1; i < sessions.length; i++) {
		const from = sessionDay(sessions[i - 1].start);
		const to = sessionDay(sessions[i].start);
		const days = daysBetween(from, to);
		if (days >= 21) out.push({ from, to, days });
	}
	return out;
}
