"use client";

import { useAuth } from "./auth-context";
import { useExercises } from "./exercise-context";
import { saveSettingToFirebase } from "./firebase-storage";
import { buildProgressSummary, PROGRESS_SUMMARY_SETTING, type ProgressSummary } from "./progress/summary";
import { analyzeTraining, type ProgressModel } from "./progress/analyze";
import { dayKey } from "./progress/weeks";
import { useSettings } from "./settings-context";
import { useTrainingLog } from "./training-log-context";
import type { PriorityTier, Routine, WeightUnit } from "./types";
import type React from "react";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

interface ProgressContextType {
	/** Null until there is at least one logged workout. */
	model: ProgressModel | null;
	unit: WeightUnit;
}

const ProgressContext = createContext<ProgressContextType>({ model: null, unit: "kg" });

/** Today's date, refreshed when the tab comes back after midnight. */
function useToday() {
	const [today, setToday] = useState(() => dayKey(new Date()));
	useEffect(() => {
		const check = () => setToday(dayKey(new Date()));
		document.addEventListener("visibilitychange", check);
		const timer = setInterval(check, 10 * 60_000);
		return () => {
			document.removeEventListener("visibilitychange", check);
			clearInterval(timer);
		};
	}, []);
	return today;
}

/**
 * Analyses the training log against the routine. The applied routine, not a
 * draft: progress compares what was done with what was planned at the time.
 */
export function ProgressProvider({
	routine,
	priorities,
	onSummary,
	children,
}: {
	routine: Routine;
	priorities: Partial<Record<PriorityTier, string[]>>;
	/** Receives the training summary Claude reads, whenever it changes. */
	onSummary?: (summary: ProgressSummary | null) => void;
	children: React.ReactNode;
}) {
	const { log } = useTrainingLog();
	const { exercises, getExercise, preferences } = useExercises();
	const { defaults } = useSettings();
	const today = useToday();
	const model = useMemo(
		() =>
			log.sessions.length
				? analyzeTraining(log, { routine, priorities, exercises, getExercise, preferences, today })
				: null,
		[log, routine, priorities, exercises, getExercise, preferences, today]
	);
	const { user } = useAuth();
	const summary = useMemo(
		() => (model ? buildProgressSummary(model, routine, defaults.weightUnit, (id) => getExercise(id)?.name ?? model.exercises.get(id)?.name ?? id) : null),
		[model, routine, defaults.weightUnit, getExercise]
	);
	const onSummaryRef = useRef(onSummary);
	onSummaryRef.current = onSummary;
	useEffect(() => {
		onSummaryRef.current?.(summary);
	}, [summary]);

	// Saved to the account for the Claude connector. Debounced, and only when the
	// content changed, so edits in the builder don't write on every keystroke.
	const saved = useRef<string | null>(null);
	useEffect(() => {
		if (!user || !summary) return;
		const timer = setTimeout(() => {
			const { generatedAt: _at, ...content } = summary;
			const key = JSON.stringify(content);
			if (key === saved.current) return;
			saveSettingToFirebase(user.uid, PROGRESS_SUMMARY_SETTING, summary)
				.then(() => (saved.current = key))
				.catch((error) => console.error("Failed to save the training summary:", error));
		}, 5000);
		return () => clearTimeout(timer);
	}, [user, summary]);

	return <ProgressContext.Provider value={{ model, unit: defaults.weightUnit }}>{children}</ProgressContext.Provider>;
}

export const useProgress = () => useContext(ProgressContext);
