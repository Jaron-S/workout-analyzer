// Per-exercise progress: a score per session (e1RM for loaded lifts), records,
// and whether the trend is going up, flat or down.

import type { Exercise } from "../types";
import { bodyweightOn, effectiveLoad, hardSets, HARD_SET_RPE, isWorking, measureOf, setScore, type Measure } from "./sets";
import type { BodyMetric, LoggedSet, Session } from "./types";
import { addDays, daysBetween, sessionDay } from "./weeks";

export interface SessionPerformance {
	sessionId: string;
	date: string;
	/** Best set's score: e1RM in kg, or reps, seconds or metres. */
	score: number;
	/** The set that scored best, with the load it moved (body weight included). */
	top: LoggedSet & { loadKg: number | null };
	/** True when this session set a new best score. */
	pr: boolean;
	workingSets: LoggedSet[];
	hardSets: number;
	/** Σ load × reps over working sets, kg. */
	volumeKg: number;
	avgRpe: number | null;
}

export type TrendTag = "gaining" | "steady" | "stalled" | "declining" | "inactive" | "new";

export interface Trend {
	tag: TrendTag;
	/** Change per 4 weeks, as a % of the typical score; null with too few sessions. */
	pctPer4Weeks: number | null;
	sessions: number;
	weeks: number;
	confidence: "high" | "medium" | "low";
	/** A short, plain reason, e.g. "+3.2% a month over 7 sessions". */
	evidence: string;
	/** Average RPE change across the window (later half minus earlier half). */
	rpeDelta: number | null;
}

export interface RepMax {
	reps: number;
	loadKg: number;
	date: string;
	rpe: number | null;
}

export interface ExerciseProgress {
	exerciseId: string;
	name: string;
	measure: Measure;
	/** Oldest first; only sessions with a score. */
	sessions: SessionPerformance[];
	/** Sessions it was logged in, scored or not. */
	timesLogged: number;
	firstDate: string;
	lastDate: string;
	best: { score: number; date: string } | null;
	/** Best of the last three sessions. */
	recent: number | null;
	/** recent as a share of best. */
	ofPeak: number | null;
	trend: Trend;
	/** Heaviest load at each rep count from 1 to 15, for loaded lifts. */
	repMaxes: RepMax[];
	hardSetsTotal: number;
}

export const TREND_WINDOW_SESSIONS = 8;
export const TREND_WINDOW_DAYS = 16 * 7;
export const INACTIVE_AFTER_DAYS = 35;

const median = (xs: number[]) => {
	const s = [...xs].sort((a, b) => a - b);
	const m = s.length >> 1;
	return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Theil–Sen slope: the median of pairwise slopes, robust to one odd session. */
export function theilSen(points: { x: number; y: number }[]): number {
	const slopes: number[] = [];
	for (let i = 0; i < points.length; i++)
		for (let j = i + 1; j < points.length; j++) {
			const dx = points[j].x - points[i].x;
			if (dx !== 0) slopes.push((points[j].y - points[i].y) / dx);
		}
	return slopes.length ? median(slopes) : 0;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function computeTrend(sessions: SessionPerformance[], today: string): Trend {
	const last = sessions[sessions.length - 1];
	const none: Trend = { tag: "new", pctPer4Weeks: null, sessions: sessions.length, weeks: 0, confidence: "low", evidence: "Not logged yet", rpeDelta: null };
	if (!last) return none;
	const sinceLast = daysBetween(last.date, today);
	const from = addDays(today, -TREND_WINDOW_DAYS);
	const window = sessions.filter((s) => s.date >= from).slice(-TREND_WINDOW_SESSIONS);
	const weeks = window.length ? Math.max(1, Math.round(daysBetween(window[0].date, last.date) / 7)) : 0;

	const rpes = window.map((s) => s.avgRpe);
	const half = window.length >> 1;
	const early = avg(rpes.slice(0, half).filter((r): r is number => r !== null));
	const late = avg(rpes.slice(half).filter((r): r is number => r !== null));
	const rpeDelta = early !== null && late !== null ? late - early : null;

	if (sinceLast > INACTIVE_AFTER_DAYS) {
		return { ...none, tag: "inactive", sessions: window.length, weeks, evidence: `Last done ${Math.round(sinceLast / 7)} weeks ago`, rpeDelta: null };
	}
	if (window.length < 4) {
		return { ...none, sessions: window.length, weeks, evidence: `${window.length} recent session${window.length === 1 ? "" : "s"}; needs 4 for a trend`, rpeDelta };
	}

	const x0 = window[0].date;
	const slope = theilSen(window.map((s) => ({ x: daysBetween(x0, s.date), y: s.score })));
	const typical = median(window.map((s) => s.score));
	const pct = typical > 0 ? ((slope * 28) / typical) * 100 : 0;
	const confidence = window.length >= 6 && weeks >= 4 ? "high" : "medium";
	const per = `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}% a month over ${window.length} sessions`;

	let tag: TrendTag;
	if (pct >= 1) tag = "gaining";
	else if (pct <= -1.5) tag = "declining";
	else {
		// Flat, and the latest sessions haven't beaten the earlier ones.
		const recentBest = Math.max(...window.slice(-3).map((s) => s.score));
		const earlierBest = Math.max(...window.slice(0, -3).map((s) => s.score));
		tag = window.length >= 6 && recentBest <= earlierBest * 1.005 ? "stalled" : "steady";
	}
	const rpeNote = rpeDelta !== null && Math.abs(rpeDelta) >= 0.3 ? `, RPE ${rpeDelta > 0 ? "up" : "down"} ${Math.abs(rpeDelta).toFixed(1)}` : "";
	return { tag, pctPer4Weeks: pct, sessions: window.length, weeks, confidence, evidence: per + rpeNote, rpeDelta };
}

export function computeExerciseProgress(
	exerciseId: string,
	sessions: Session[],
	body: BodyMetric[],
	getExercise: (id: string) => Exercise | undefined,
	today: string,
	rpeThreshold = HARD_SET_RPE
): ExerciseProgress | null {
	const exercise = getExercise(exerciseId);
	let title = exercise?.name ?? "";
	const perf: SessionPerformance[] = [];
	const repBest = new Map<number, RepMax>();
	let timesLogged = 0;
	let firstDate = "";
	let lastDate = "";
	let hardTotal = 0;
	let best = -Infinity;
	let measure: Measure = "load";

	for (const session of sessions) {
		const date = sessionDay(session.start);
		for (const ex of session.exercises) {
			if (ex.exerciseId !== exerciseId) continue;
			if (!title) title = ex.title;
			measure = measureOf(exercise, title);
			timesLogged++;
			if (!firstDate) firstDate = date;
			lastDate = date;
			const working = ex.sets.filter(isWorking);
			const hard = hardSets(ex, rpeThreshold);
			hardTotal += hard.length;
			const bw = bodyweightOn(body, date);
			let top: SessionPerformance["top"] | null = null;
			let topScore = -Infinity;
			let volume = 0;
			for (const s of working) {
				const load = effectiveLoad(s, measure, title, bw);
				if (load !== null && s.reps) {
					volume += load * s.reps;
					if (s.reps <= 15) {
						const prev = repBest.get(s.reps);
						if (!prev || load > prev.loadKg) repBest.set(s.reps, { reps: s.reps, loadKg: load, date, rpe: s.rpe });
					}
				}
				const score = setScore(s, measure, title, bw);
				if (score !== null && score > topScore) {
					topScore = score;
					top = { ...s, loadKg: load };
				}
			}
			if (!top) continue;
			const rpes = working.map((s) => s.rpe).filter((r): r is number => r !== null);
			const pr = topScore > best;
			if (pr) best = topScore;
			perf.push({
				sessionId: session.id,
				date,
				score: topScore,
				top,
				pr: pr && perf.length > 0,
				workingSets: working,
				hardSets: hard.length,
				volumeKg: volume,
				avgRpe: avg(rpes),
			});
		}
	}
	if (timesLogged === 0) return null;

	const bestSession = perf.reduce<SessionPerformance | null>((b, s) => (!b || s.score > b.score ? s : b), null);
	const recent = perf.length ? Math.max(...perf.slice(-3).map((s) => s.score)) : null;

	// Rep maxes that a heavier load at more reps already beats aren't records.
	const repMaxes = [...repBest.values()]
		.sort((a, b) => a.reps - b.reps)
		.filter((r, i, all) => !all.slice(i + 1).some((o) => o.loadKg >= r.loadKg));

	return {
		exerciseId,
		name: title || exerciseId,
		measure,
		sessions: perf,
		timesLogged,
		firstDate,
		lastDate,
		best: bestSession ? { score: bestSession.score, date: bestSession.date } : null,
		recent,
		ofPeak: bestSession && recent !== null && bestSession.score > 0 ? recent / bestSession.score : null,
		trend: computeTrend(perf, today),
		repMaxes,
		hardSetsTotal: hardTotal,
	};
}
