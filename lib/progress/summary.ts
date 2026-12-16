// A compact, JSON-safe digest of the user's training, written to their account
// after each sync so Claude (in the app and through the connector) can answer
// questions about progress without the full workout log. Numbers are already
// in the user's unit; text renderers below turn it into tool results.

import type { PriorityTier, Routine, WeightUnit } from "../types";
import type { ProgressModel } from "./analyze";
import type { TrendTag } from "./exercises";
import { formatScore, formatSet } from "./format";
import type { Measure } from "./sets";
import { toUnit } from "./sets";

export const PROGRESS_SUMMARY_SETTING = "progressSummary";

const WEEKS = 16;
const SERIES = 16;
const MAX_EXERCISES = 60;
const r1 = (n: number) => Math.round(n * 10) / 10;

export interface SummaryExercise {
	id: string;
	name: string;
	measure: Measure;
	inRoutine: boolean;
	sessions: number;
	first: string;
	last: string;
	/** Display strings in the user's unit, e.g. "209 lb" (est. 1RM) or "15 reps". */
	best: string | null;
	bestDate: string | null;
	recent: string | null;
	/** Recent as a % of best. */
	ofPeak: number | null;
	trend: { tag: TrendTag; pctPer4Weeks: number | null; evidence: string; rpeDelta: number | null };
	/** The last session's working sets, e.g. "100 × 8 @ 9, 100 × 7 @ 9.5". */
	lastSets: string;
	/** [date, score in the display unit], oldest first; PRs flagged. */
	series: [string, number, boolean][];
	/** Heaviest load per rep count, display strings. */
	repMaxes: string[];
}

export interface ProgressSummary {
	version: 1;
	generatedAt: string;
	today: string;
	unit: WeightUnit;
	totals: ProgressModel["totals"];
	adherence: {
		goal: number;
		streak: number;
		/** Sessions per week for the last 12 weeks, oldest first. */
		recentWeeks: { week: string; sessions: number }[];
		thisWeek: { sessions: number; hardSets: number; plannedSets: number; days: { name: string; doneOn: string | null }[] };
		days: { name: string; done: number; of: number }[];
	};
	/** Per-week hard sets per muscle (fractional, by muscle weightings), oldest first. */
	weeks: { week: string; sessions: number; hardSets: number; avgRpe: number | null; minutes: number; muscles: Record<string, number> }[];
	/** Planned vs delivered weekly sets for each muscle, over the recent window. */
	checks: {
		muscle: string;
		tier?: PriorityTier;
		planned: number;
		actual: number;
		target?: [number, number];
		causes: { kind: string; day: string; exercise: string; planned: number; actual: number; timesDone: number; daySessions: number }[];
		extras: { exercise: string; sets: number }[];
	}[];
	muscles: { muscle: string; pctPer4Weeks: number | null; lastTrained: string | null; exercises: { name: string; share: number }[] }[];
	exercises: SummaryExercise[];
	body: { latest: string | null; date: string | null; bodyFatPct: number | null; per4Weeks: string | null; phase: string | null };
	layoffs: { from: string; to: string; days: number }[];
	insights: { tone: string; title: string; detail: string; evidence: string[] }[];
	/** Routine exercises with no logged sessions. */
	routineUnlogged?: string[];
}

export function buildProgressSummary(
	model: ProgressModel,
	routine: Routine,
	unit: WeightUnit,
	nameOf: (id: string) => string
): ProgressSummary {
	const inRoutine = new Set(routine.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)));
	const display = (score: number, measure: Measure) =>
		measure === "load" || measure === "bodyweight" || measure === "assisted" ? r1(toUnit(score, unit)) : Math.round(score);
	const dayName = new Map(routine.days.map((d) => [d.id, d.name]));

	// Routine exercises first, then the most recently trained.
	const ids = [...model.exerciseOrder].sort((a, b) => Number(inRoutine.has(b)) - Number(inRoutine.has(a))).slice(0, MAX_EXERCISES);
	const exercises: SummaryExercise[] = [];
	for (const id of ids) {
		const p = model.exercises.get(id);
		if (!p) continue;
		const last = p.sessions[p.sessions.length - 1];
		exercises.push({
			id,
			name: p.name,
			measure: p.measure,
			inRoutine: inRoutine.has(id),
			sessions: p.timesLogged,
			first: p.firstDate,
			last: p.lastDate,
			best: p.best ? formatScore(p.best.score, p.measure, unit) : null,
			bestDate: p.best?.date ?? null,
			recent: p.recent !== null ? formatScore(p.recent, p.measure, unit) : null,
			ofPeak: p.ofPeak !== null ? Math.round(p.ofPeak * 100) : null,
			trend: { tag: p.trend.tag, pctPer4Weeks: p.trend.pctPer4Weeks !== null ? r1(p.trend.pctPer4Weeks) : null, evidence: p.trend.evidence, rpeDelta: p.trend.rpeDelta !== null ? r1(p.trend.rpeDelta) : null },
			lastSets: last ? last.workingSets.map((s) => formatSet(s, unit, p.measure)).join(", ") : "",
			series: p.sessions.slice(-SERIES).map((s) => [s.date, display(s.score, p.measure), s.pr]),
			repMaxes: p.repMaxes.slice(0, 10).map((m) => `${m.reps} reps: ${formatScore(m.loadKg, "load", unit)} (${m.date})`),
		});
	}

	const latest = model.body.latest;
	return {
		version: 1,
		generatedAt: new Date().toISOString(),
		today: model.today,
		unit,
		totals: model.totals,
		adherence: {
			goal: model.adherence.goal,
			streak: model.adherence.streak,
			recentWeeks: model.adherence.weeks.slice(-12).map((w) => ({ week: w.week, sessions: w.sessions })),
			thisWeek: {
				sessions: model.adherence.thisWeek.sessions,
				hardSets: r1(model.adherence.thisWeek.hardSets),
				plannedSets: r1(model.adherence.thisWeek.plannedSets),
				days: model.adherence.thisWeek.days.map((d) => ({ name: d.name, doneOn: d.doneOn })),
			},
			days: model.adherence.days.map((d) => ({ name: d.dayName, done: d.sessions, of: d.weeks })),
		},
		weeks: model.weeks.slice(-WEEKS).map((w) => ({
			week: w.week,
			sessions: w.sessions,
			hardSets: r1(w.hardSets),
			avgRpe: w.avgRpe !== null ? r1(w.avgRpe) : null,
			minutes: Math.round(w.minutes),
			muscles: Object.fromEntries(Object.entries(w.muscles).filter(([, n]) => n >= 0.05).map(([m, n]) => [m, r1(n)])),
		})),
		checks: model.checks.map((c) => ({
			muscle: c.muscle,
			tier: c.tier,
			planned: r1(c.planned),
			actual: r1(c.actual),
			target: c.targetMin !== undefined && c.targetMax !== undefined ? [c.targetMin, c.targetMax] : undefined,
			causes: c.causes.slice(0, 4).map((x) => ({
				kind: x.kind,
				day: dayName.get(x.dayId) ?? x.dayName,
				exercise: nameOf(x.exerciseId),
				planned: r1(x.planned),
				actual: r1(x.actual),
				timesDone: x.timesDone,
				daySessions: x.daySessions,
			})),
			extras: c.extras.slice(0, 4).map((x) => ({ exercise: nameOf(x.exerciseId), sets: r1(x.sets) })),
		})),
		muscles: [...model.muscles.values()].map((m) => ({
			muscle: m.muscle,
			pctPer4Weeks: m.pctPer4Weeks !== null ? r1(m.pctPer4Weeks) : null,
			lastTrained: m.lastTrained,
			exercises: m.exercises.slice(0, 5).map((e) => ({ name: nameOf(e.exerciseId), share: Math.round(e.share * 100) })),
		})),
		exercises,
		body: {
			latest: latest?.weightKg ? formatScore(latest.weightKg, "load", unit) : null,
			date: latest?.date ?? null,
			bodyFatPct: model.body.points.findLast((p) => p.bodyFatPct !== null)?.bodyFatPct ?? null,
			per4Weeks: model.body.kgPer4Weeks !== null ? `${model.body.kgPer4Weeks >= 0 ? "+" : "−"}${r1(Math.abs(toUnit(model.body.kgPer4Weeks, unit)))} ${unit}` : null,
			phase: model.body.phase,
		},
		layoffs: model.layoffs.slice(-5),
		routineUnlogged: [...inRoutine].filter((id) => !model.exercises.has(id)).map(nameOf),
		insights: model.insights.slice(0, 12).map((i) => ({ tone: i.tone, title: i.title, detail: i.detail, evidence: i.evidence })),
	};
}

// --- Text for Claude ---

const NO_SUMMARY =
	"No training history yet. The user needs to connect Hevy in Setsmith (Settings) and open Progress while signed in; the summary is written after each sync.";

const pct = (n: number | null) => (n === null ? "n/a" : `${n >= 0 ? "+" : ""}${n}%`);

export function describeTraining(s: ProgressSummary | null | undefined): string {
	if (!s) return NO_SUMMARY;
	const lines: string[] = [];
	lines.push(`Training summary as of ${s.today} (synced ${s.generatedAt.slice(0, 16).replace("T", " ")} UTC). Weights in ${s.unit}; "hard sets" are working sets at RPE 7 or above, counted per muscle by its weighting.`);
	lines.push(`${s.totals.sessions} workouts since ${s.totals.firstDate ?? "?"}, last on ${s.totals.lastDate ?? "?"}.`);
	const a = s.adherence;
	lines.push(
		`\nConsistency: routine calls for ${a.goal} sessions a week; streak ${a.streak} week${a.streak === 1 ? "" : "s"} meeting it. Sessions per week, last 12 weeks ending with this one: ${a.recentWeeks.map((w) => w.sessions).join(" ")}.`
	);
	lines.push(
		`This week: ${a.thisWeek.sessions} sessions, ${a.thisWeek.hardSets} of ${a.thisWeek.plannedSets} planned hard sets. ${a.thisWeek.days.map((d) => `${d.name}: ${d.doneOn ?? "not yet"}`).join("; ")}.`
	);
	if (a.days.length) lines.push(`Routine days done over the recent window: ${a.days.map((d) => `${d.name} ${d.done}/${d.of}`).join(", ")}.`);
	if (s.insights.length) {
		lines.push("\nWhat stands out:");
		for (const i of s.insights) lines.push(`- [${i.tone}] ${i.title}. ${i.detail}${i.evidence.length ? ` (${i.evidence.join("; ")})` : ""}`);
	}
	lines.push("\nPlanned vs actual weekly hard sets (recent window):");
	for (const c of s.checks.filter((c) => c.planned > 0 || c.actual > 0)) {
		lines.push(`- ${c.muscle}${c.tier ? ` [${c.tier}]` : ""}: actual ${c.actual}, planned ${c.planned}${c.target ? `, target ${c.target[0]}–${c.target[1]}` : ""}`);
	}
	const routineLifts = s.exercises.filter((e) => e.inRoutine);
	if (routineLifts.length) {
		lines.push("\nRoutine exercises (recent best est. 1RM or reps, trend):");
		for (const e of routineLifts) {
			lines.push(
				e.recent
					? `- ${e.name}: ${e.recent} (best ${e.best}), ${e.trend.tag}, ${e.trend.evidence}. Last: ${e.lastSets}`
					: `- ${e.name}: logged ${e.sessions} time${e.sessions === 1 ? "" : "s"}, no scored sets yet.`
			);
		}
		const unlogged = s.routineUnlogged ?? [];
		if (unlogged.length) lines.push(`- Never logged: ${unlogged.join(", ")}.`);
	}
	if (s.body.latest) {
		lines.push(`\nBody weight: ${s.body.latest} on ${s.body.date}${s.body.bodyFatPct !== null ? `, ${s.body.bodyFatPct}% body fat` : ""}${s.body.per4Weeks ? `; ${s.body.per4Weeks} per 4 weeks (${s.body.phase})` : ""}.`);
	}
	if (s.layoffs.length) lines.push(`Breaks of 3+ weeks: ${s.layoffs.map((l) => `${l.from} to ${l.to} (${l.days} days)`).join("; ")}.`);
	lines.push("\nUse exercise_progress and muscle_progress for detail.");
	return lines.join("\n");
}

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function describeExerciseProgress(s: ProgressSummary | null | undefined, query: string): string {
	if (!s) return NO_SUMMARY;
	const q = norm(query);
	const matches = s.exercises.filter((e) => e.id === query || norm(e.name).includes(q) || q.split(" ").every((w) => norm(e.name).includes(w)));
	if (matches.length === 0) {
		return `No logged exercise matches "${query}". Logged exercises include: ${s.exercises.slice(0, 30).map((e) => e.name).join(", ")}.`;
	}
	return matches
		.slice(0, 3)
		.map((e) => {
			const unitLabel = e.measure === "reps" ? "reps" : e.measure === "duration" ? "s" : e.measure === "distance" ? "m" : `${s.unit} est. 1RM`;
			return [
				`${e.name} [${e.id}]${e.inRoutine ? " (in routine)" : ""}: ${e.sessions} sessions, ${e.first} to ${e.last}.`,
				`Best ${e.best ?? "n/a"} on ${e.bestDate ?? "?"}; recent ${e.recent ?? "n/a"} (${e.ofPeak ?? "?"}% of best).`,
				`Trend: ${e.trend.tag}, ${e.trend.evidence}${e.trend.rpeDelta !== null ? `, RPE change ${e.trend.rpeDelta >= 0 ? "+" : ""}${e.trend.rpeDelta}` : ""}.`,
				`Last session: ${e.lastSets}`,
				`Session bests (${unitLabel}, * = record): ${e.series.map(([d, v, pr]) => `${d} ${v}${pr ? "*" : ""}`).join(", ")}`,
				e.repMaxes.length ? `Rep records: ${e.repMaxes.join("; ")}` : "",
			]
				.filter(Boolean)
				.join("\n");
		})
		.join("\n\n");
}

const CAUSE: Record<string, string> = {
	"day-missed": "its day was missed",
	skipped: "skipped within the day",
	"fewer-sets": "fewer sets than planned",
	"easy-sets": "sets below RPE 7",
};

export function describeMuscleProgress(s: ProgressSummary | null | undefined, muscle: string): string {
	if (!s) return NO_SUMMARY;
	const m = norm(muscle);
	const check = s.checks.find((c) => norm(c.muscle) === m);
	const trend = s.muscles.find((x) => norm(x.muscle) === m);
	if (!check && !trend) return `No data for "${muscle}". Muscles: ${s.checks.map((c) => c.muscle).join(", ")}.`;
	const name = check?.muscle ?? trend!.muscle;
	const lines = [`${name}${check?.tier ? ` (tier ${check.tier})` : ""}`];
	if (check) {
		lines.push(`Weekly hard sets: actual ${check.actual}, planned ${check.planned}${check.target ? `, tier target ${check.target[0]}–${check.target[1]}` : ""}.`);
		for (const c of check.causes) lines.push(`- ${c.exercise} (${c.day}): ${c.actual} of ${c.planned} sets a week; ${CAUSE[c.kind] ?? c.kind}; done in ${c.timesDone} of ${c.daySessions} sessions of that day.`);
		for (const x of check.extras) lines.push(`- Outside the plan: ${x.exercise} added ${x.sets} sets a week.`);
	}
	lines.push(`Per week, oldest first: ${s.weeks.map((w) => `${w.week} ${w.muscles[name] ?? 0}`).join(", ")}.`);
	if (trend) {
		lines.push(`Strength trend across its exercises: ${pct(trend.pctPer4Weeks)} per 4 weeks; last trained ${trend.lastTrained ?? "never"}.`);
		if (trend.exercises.length) lines.push(`Its sets came from: ${trend.exercises.map((e) => `${e.name} ${e.share}%`).join(", ")}.`);
	}
	return lines.join("\n");
}
