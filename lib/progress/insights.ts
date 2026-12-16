// Short, ranked observations about the log, each with its evidence and at
// most one action. Rules, not a model: every insight can say why it fired.

import { exercisesFor } from "../suggestions";
import type { Exercise } from "../types";
import type { AnalyzeContext, ProgressModel } from "./analyze";
import type { Cause } from "./plan";
import { addDays, daysBetween, shortDate, weekOf } from "./weeks";

export type InsightTone = "good" | "warn" | "bad" | "info";

export type InsightAction =
	| { kind: "move-first"; label: string; dayId: string; exerciseId: string }
	| { kind: "swap"; label: string; dayId: string; exerciseId: string; toId: string }
	| { kind: "open-exercise"; label: string; exerciseId: string }
	| { kind: "open-muscle"; label: string; muscle: string }
	| { kind: "fix-weightings"; label: string; exerciseId: string };

export interface Insight {
	id: string;
	tone: InsightTone;
	title: string;
	detail: string;
	evidence: string[];
	/** Higher shows first. */
	weight: number;
	muscle?: string;
	exerciseId?: string;
	action?: InsightAction;
}

const PRIORITY_WEIGHT: Record<string, number> = { S: 100, A: 80, B: 60, C: 30, D: 15, F: 5 };
const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

function describeCause(c: Cause, name: string): string {
	switch (c.kind) {
		case "day-missed":
			return `${c.dayName} was done in ${c.daySessions} of ${c.weeks} week${c.weeks === 1 ? "" : "s"}`;
		case "skipped": {
			const skipped = `${name} was skipped in ${c.daySessions - c.timesDone === c.daySessions && c.daySessions === 2 ? "both" : `${c.daySessions - c.timesDone} of ${c.daySessions}`} ${c.dayName} sessions`;
			return c.daySessions < c.weeks ? `${c.dayName} was done in ${c.daySessions} of ${c.weeks} weeks, and ${skipped.replace(` ${c.dayName} sessions`, " of them")}` : skipped;
		}
		case "fewer-sets":
			return `${name} got fewer hard sets than planned`;
		case "easy-sets":
			return `${name}'s sets were mostly logged below RPE 7, so they don't count as hard sets`;
	}
}

export function buildInsights(model: ProgressModel, ctx: AnalyzeContext): Insight[] {
	const out: Insight[] = [];
	const name = (id: string) => ctx.getExercise(id)?.name ?? model.exercises.get(id)?.name ?? id;
	const routineIds = new Set(ctx.routine.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)));
	const { adherence, checks, today } = model;
	if (model.sessions.length === 0) return out;

	// 1. Priority muscles getting less than planned and less than their tier needs.
	for (const c of checks) {
		if (!c.tier || c.targetMin === undefined || adherence.windowWeeks.length === 0) continue;
		if (c.actual >= c.targetMin * 0.9 || c.planned < c.targetMin * 0.9) continue;
		const top = c.causes[0];
		const evidence = [`Planned ${fmt(c.planned)} sets a week; averaged ${fmt(c.actual)} over the last ${adherence.windowWeeks.length} training week${adherence.windowWeeks.length === 1 ? "" : "s"}`];
		if (top) evidence.push(describeCause(top, name(top.exerciseId)));
		const day = top && ctx.routine.days.find((d) => d.id === top.dayId);
		const isFirst = day?.exercises[0]?.exerciseId === top?.exerciseId;
		out.push({
			id: `under:${c.muscle}`,
			tone: "bad",
			title: `${c.muscle} is getting ${fmt(c.actual)} sets a week, not ${fmt(c.planned)}`,
			detail: `Its ${c.tier}-tier target is ${c.targetMin}–${c.targetMax} sets. The plan is fine; the sessions aren't delivering it.`,
			evidence,
			weight: (PRIORITY_WEIGHT[c.tier] ?? 10) + (c.targetMin - c.actual) * 3,
			muscle: c.muscle,
			action:
				top && top.kind === "skipped" && day && !isFirst
					? { kind: "move-first", label: `Move ${name(top.exerciseId)} to the start of ${day.name}`, dayId: day.id, exerciseId: top.exerciseId }
					: { kind: "open-muscle", label: `See ${c.muscle}`, muscle: c.muscle },
		});
	}

	// 2. Stalled or declining lifts in the current routine.
	for (const id of routineIds) {
		const p = model.exercises.get(id);
		if (!p || (p.trend.tag !== "stalled" && p.trend.tag !== "declining")) continue;
		const primary = ctx.getExercise(id)?.muscle_weightings[0]?.muscle;
		const tier = primary ? Object.entries(ctx.priorities).find(([, m]) => m?.includes(primary))?.[0] : undefined;
		const day = ctx.routine.days.find((d) => d.exercises.some((e) => e.exerciseId === id));
		let swap: Exercise | undefined;
		if (primary) {
			const exclude = new Set([...routineIds, id]);
			swap = exercisesFor(primary, ctx.exercises, exclude, ctx.preferences)[0];
		}
		const rising = (p.trend.rpeDelta ?? 0) >= 0.3;
		out.push({
			id: `stall:${id}`,
			tone: p.trend.tag === "declining" ? "bad" : "warn",
			title: `${p.name} has ${p.trend.tag === "declining" ? "been going backwards" : "stalled"}`,
			detail: rising
				? "Effort is rising while performance isn't, which usually means fatigue more than a weak exercise."
				: "A new variation, a different rep range or one more set usually restarts progress.",
			evidence: [p.trend.evidence, ...(p.best ? [`Best e1RM was on ${shortDate(p.best.date, today)}`] : [])],
			weight: 40 + (tier ? (PRIORITY_WEIGHT[tier] ?? 0) / 2 : 0) + (p.trend.tag === "declining" ? 10 : 0),
			exerciseId: id,
			muscle: primary,
			action:
				swap && day && !rising
					? { kind: "swap", label: `Swap for ${swap.name}`, dayId: day.id, exerciseId: id, toId: swap.id }
					: { kind: "open-exercise", label: "See the trend", exerciseId: id },
		});
	}

	// 3. Fatigue: performance down at the same or higher effort across several lifts.
	const recentFrom = addDays(today, -14);
	const priorFrom = addDays(today, -42);
	const changes: { id: string; pct: number }[] = [];
	let rpeRecent: number[] = [];
	let rpePrior: number[] = [];
	for (const p of model.exercises.values()) {
		if (p.measure !== "load" && p.measure !== "bodyweight" && p.measure !== "assisted") continue;
		const recent = p.sessions.filter((s) => s.date >= recentFrom);
		const prior = p.sessions.filter((s) => s.date >= priorFrom && s.date < recentFrom);
		if (recent.length < 1 || prior.length < 2) continue;
		const best = (xs: typeof recent) => Math.max(...xs.map((s) => s.score));
		changes.push({ id: p.exerciseId, pct: (best(recent) / best(prior) - 1) * 100 });
		rpeRecent = rpeRecent.concat(recent.map((s) => s.avgRpe).filter((r): r is number => r !== null));
		rpePrior = rpePrior.concat(prior.map((s) => s.avgRpe).filter((r): r is number => r !== null));
	}
	if (changes.length >= 3) {
		const sorted = changes.map((c) => c.pct).sort((a, b) => a - b);
		const med = sorted[sorted.length >> 1];
		const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
		const rpeDelta = rpeRecent.length && rpePrior.length ? mean(rpeRecent) - mean(rpePrior) : 0;
		const down = changes.filter((c) => c.pct <= -3);
		if (med <= -3 && rpeDelta >= -0.1 && down.length >= 3) {
			out.push({
				id: "fatigue",
				tone: "warn",
				title: "Fatigue looks like it's building",
				detail: "Most lifts are down on the previous month at the same or higher effort. A lighter week (about half the sets, same weights) usually brings performance back above where it was.",
				evidence: [
					`${down.length} of ${changes.length} lifts down 3% or more in the last 2 weeks`,
					...down.slice(0, 3).map((c) => `${name(c.id)}: ${fmt(c.pct)}%`),
					...(rpeDelta ? [`Average RPE ${rpeDelta >= 0 ? "+" : ""}${fmt(rpeDelta)}`] : []),
				],
				weight: 90,
			});
		}
	}

	// 4. Records in the last 7 days.
	const weekAgo = addDays(today, -7);
	const prs = [...model.exercises.values()].filter((p) => p.sessions.some((s) => s.pr && s.date > weekAgo));
	if (prs.length) {
		out.push({
			id: "prs",
			tone: "good",
			title: `${prs.length} new record${prs.length === 1 ? "" : "s"} this week`,
			detail: prs.map((p) => p.name).slice(0, 4).join(", ") + (prs.length > 4 ? ` and ${prs.length - 4} more` : ""),
			evidence: [],
			weight: 50,
			exerciseId: prs[0].exerciseId,
			action: { kind: "open-exercise", label: `See ${prs[0].name}`, exerciseId: prs[0].exerciseId },
		});
	}

	// 5. Consistency: the last two complete weeks under the goal.
	const current = weekOf(today);
	const complete = adherence.weeks.filter((w) => w.week < current);
	const lastTwo = complete.slice(-2);
	if (adherence.goal > 0 && lastTwo.length === 2 && lastTwo.every((w) => w.sessions < adherence.goal)) {
		out.push({
			id: "consistency",
			tone: "warn",
			title: `${lastTwo[0].sessions + lastTwo[1].sessions} of ${adherence.goal * 2} sessions in the last two weeks`,
			detail: `The routine has ${adherence.goal} days a week. If that's not fitting right now, a shorter split that you finish beats a longer one you don't.`,
			evidence: lastTwo.map((w) => `Week of ${shortDate(w.week, today)}: ${w.sessions} session${w.sessions === 1 ? "" : "s"}`),
			weight: 70,
		});
	}

	// 6. Coming back from a layoff.
	const layoff = model.layoffs[model.layoffs.length - 1];
	if (layoff && daysBetween(layoff.to, today) <= 16 * 7) {
		const back = [...model.exercises.values()]
			.filter((p) => (p.measure === "load" || p.measure === "bodyweight") && p.sessions.some((s) => s.date >= layoff.to))
			.map((p) => {
				const before = p.sessions.filter((s) => s.date <= layoff.from);
				const after = p.sessions.filter((s) => s.date >= layoff.to);
				if (before.length < 3 || after.length < 1) return null;
				const peak = Math.max(...before.slice(-6).map((s) => s.score));
				const now = Math.max(...after.slice(-3).map((s) => s.score));
				return { p, ratio: now / peak, sessions: before.length };
			})
			.filter((x): x is NonNullable<typeof x> => x !== null)
			.sort((a, b) => b.sessions - a.sessions)
			.slice(0, 4);
		if (back.length) {
			const avg = back.reduce((n, b) => n + b.ratio, 0) / back.length;
			out.push({
				id: "comeback",
				tone: avg >= 0.98 ? "good" : "info",
				title: avg >= 0.98 ? "You're back to your pre-break strength" : `${Math.round(avg * 100)}% of the way back after your break`,
				detail: `${Math.round(layoff.days / 7)} weeks off, ${shortDate(layoff.from, today)} to ${shortDate(layoff.to, today)}. Strength usually returns faster than it was first built.`,
				evidence: back.map((b) => `${b.p.name}: ${Math.round(b.ratio * 100)}% of its pre-break level`),
				weight: 45,
			});
		}
	}

	// 7. Effort creeping up over the long run.
	const rpeOver = (from: string, to: string) => {
		const ws = model.weeks.filter((w) => w.week >= from && w.week < to && w.avgRpe !== null);
		return ws.length >= 4 ? ws.reduce((n, w) => n + w.avgRpe!, 0) / ws.length : null;
	};
	const recentRpe = rpeOver(addDays(current, -8 * 7), current);
	const yearRpe = rpeOver(addDays(current, -60 * 7), addDays(current, -8 * 7));
	if (recentRpe !== null && yearRpe !== null && recentRpe - yearRpe >= 0.4) {
		out.push({
			id: "rpe-creep",
			tone: "info",
			title: `Your sets are harder than they used to be: RPE ${fmt(recentRpe)} vs ${fmt(yearRpe)}`,
			detail: "Training closer to failure helps growth, but if strength isn't rising with it, the extra effort is mostly extra fatigue.",
			evidence: [`Last 8 weeks average RPE ${fmt(recentRpe)}; the year before ${fmt(yearRpe)}`],
			weight: 25,
		});
	}

	// 8. Exercises that count toward no muscle.
	const missing = model.unmapped.filter((u) => u.sets >= 10);
	if (missing.length) {
		out.push({
			id: "unmapped",
			tone: "info",
			title: `${missing.length} logged exercise${missing.length === 1 ? " counts" : "s count"} toward no muscle`,
			detail: "Setsmith doesn't know which muscles these train, so their sets are missing from your volume. Set their muscles to count them.",
			evidence: missing.slice(0, 4).map((u) => `${u.title}: ${u.sets} sets`),
			weight: 35,
			action: ctx.getExercise(missing[0].exerciseId)
				? { kind: "fix-weightings", label: `Set muscles for ${missing[0].title}`, exerciseId: missing[0].exerciseId }
				: undefined,
		});
	}

	return out.sort((a, b) => b.weight - a.weight);
}
