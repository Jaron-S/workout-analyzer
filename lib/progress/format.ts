// Plain-text formatting for scores and sets, shared by the app and the
// training summary Claude reads.

import type { WeightUnit } from "../types";
import { formatWeight, type Measure } from "./sets";
import type { LoggedSet } from "./types";

/** A score in the exercise's own measure: "185 lb", "12 reps", "45 s". */
export function formatScore(score: number, measure: Measure, unit: WeightUnit): string {
	switch (measure) {
		case "reps":
			return `${Math.round(score)} reps`;
		case "duration":
			return score >= 120 ? `${Math.floor(score / 60)}:${String(Math.round(score % 60)).padStart(2, "0")}` : `${Math.round(score)} s`;
		case "distance":
			return score >= 1000 ? `${(score / 1000).toFixed(1)} km` : `${Math.round(score)} m`;
		default:
			return formatWeight(score, unit);
	}
}

/** What the headline number is called for this measure. */
export const scoreLabel = (measure: Measure) =>
	measure === "reps" ? "Best reps" : measure === "duration" ? "Longest" : measure === "distance" ? "Furthest" : "Est. 1RM";

/** "100 × 8 @ 9", or "12 reps", "45 s". Weight is the weight on the bar, not body weight. */
export function formatSet(s: LoggedSet, unit: WeightUnit, measure: Measure = "load"): string {
	const rpe = s.rpe !== null ? ` @ ${s.rpe}` : "";
	if (measure === "duration") return `${s.durationS ?? 0} s${rpe}`;
	if (measure === "distance") return `${s.distanceM ?? 0} m`;
	if ((measure === "bodyweight" || measure === "assisted" || measure === "reps") && !s.weightKg) return `${s.reps ?? 0} reps${rpe}`;
	const w = s.weightKg ? formatWeight(s.weightKg, unit, false) : "0";
	const sign = measure === "assisted" ? "−" : measure === "bodyweight" ? "+" : "";
	return `${sign}${w} × ${s.reps ?? 0}${rpe}`;
}
