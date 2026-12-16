"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback } from "react";

export type Mode = "plan" | "progress";
export type ProgressTab = "overview" | "muscles" | "exercises" | "history";

export interface AppNav {
	mode: Mode;
	tab: ProgressTab;
	/** The muscle or exercise open in Progress. */
	muscle: string | null;
	exercise: string | null;
}

const TABS: ProgressTab[] = ["overview", "muscles", "exercises", "history"];

/**
 * Where the user is, kept in the URL (?tab=muscles&muscle=Chest, ?view=plan)
 * so the back button, reloads and links land on the same screen. The view is
 * only written when it isn't the default: Progress once a training log is
 * connected, the planner otherwise.
 */
export function useAppNav(defaultMode: Mode = "plan") {
	const params = useSearchParams();
	const pathname = usePathname();

	const tabParam = params.get("tab") as ProgressTab | null;
	const view = params.get("view");
	const nav: AppNav = {
		mode: view === "progress" || view === "plan" ? view : defaultMode,
		tab: tabParam && TABS.includes(tabParam) ? tabParam : "overview",
		muscle: params.get("muscle"),
		exercise: params.get("exercise"),
	};

	const go = useCallback(
		(next: Partial<AppNav>, { replace = false }: { replace?: boolean } = {}) => {
			const merged = { ...nav, ...next };
			const q = new URLSearchParams();
			if (merged.mode !== defaultMode) q.set("view", merged.mode);
			if (merged.mode === "progress") {
				if (merged.tab !== "overview") q.set("tab", merged.tab);
				if (merged.muscle) q.set("muscle", merged.muscle);
				if (merged.exercise) q.set("exercise", merged.exercise);
			}
			const url = q.size ? `${pathname}?${q}` : pathname;
			// Native history updates useSearchParams without a server round trip.
			if (replace) window.history.replaceState(null, "", url);
			else window.history.pushState(null, "", url);
			document.querySelector("main")?.scrollTo({ top: 0 });
			window.scrollTo({ top: 0 });
		},
		// nav is rebuilt from params on every render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[params, pathname, defaultMode]
	);

	/** Whether the URL names the view, rather than it falling back to the default. */
	const explicit = view === "progress" || view === "plan";
	return { nav, go, explicit };
}
