"use client";

import { formatSet, Section } from "@/components/progress/bits";
import type { AppNav } from "@/hooks/use-app-nav";
import { useExercises } from "@/lib/exercise-context";
import type { ProgressModel } from "@/lib/progress/analyze";
import { dayMatcher } from "@/lib/progress/plan";
import { hardSets, isWorking, measureOf } from "@/lib/progress/sets";
import { sessionDay, shortDate, weekOf } from "@/lib/progress/weeks";
import type { Routine, WeightUnit } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";

const PAGE = 12;

/** Every workout, newest first, grouped by week. */
export function History({ model, routine, unit, go }: { model: ProgressModel; routine: Routine; unit: WeightUnit; go: (next: Partial<AppNav>) => void }) {
	const { getExercise } = useExercises();
	const [weeksShown, setWeeksShown] = useState(PAGE);
	const [open, setOpen] = useState<string | null>(null);
	const match = useMemo(() => dayMatcher(routine), [routine]);
	const prSessions = useMemo(() => {
		const m = new Map<string, number>();
		for (const p of model.exercises.values()) for (const s of p.sessions) if (s.pr) m.set(s.sessionId, (m.get(s.sessionId) ?? 0) + 1);
		return m;
	}, [model]);

	const weeks = useMemo(() => {
		const byWeek = new Map<string, typeof model.sessions>();
		for (const s of [...model.sessions].reverse()) {
			const w = weekOf(sessionDay(s.start));
			byWeek.set(w, [...(byWeek.get(w) ?? []), s]);
		}
		return [...byWeek];
	}, [model]);

	return (
		<Section title="History" subtitle={`${model.totals.sessions} workouts since ${shortDate(model.totals.firstDate!, model.today)}`}>
			<div className="space-y-5">
				{weeks.slice(0, weeksShown).map(([week, sessions]) => (
					<div key={week} className="space-y-2">
						<h4 className="text-xs font-medium text-muted-foreground">
							Week of {shortDate(week, model.today)} · {sessions.length} workout{sessions.length === 1 ? "" : "s"}
						</h4>
						<ul className="space-y-1.5">
							{sessions.map((s) => {
								const minutes = Math.round((new Date(s.end).getTime() - new Date(s.start).getTime()) / 60_000);
								const hard = s.exercises.reduce((n, e) => n + hardSets(e).length, 0);
								const planned = match(s);
								const prs = prSessions.get(s.id) ?? 0;
								const isOpen = open === s.id;
								return (
									<li key={s.id} className="rounded-lg bg-surface">
										<button type="button" onClick={() => setOpen(isOpen ? null : s.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left" aria-expanded={isOpen}>
											<div className="w-12 shrink-0 text-xs text-muted-foreground">{shortDate(sessionDay(s.start), model.today).replace(/ \d{4}$/, "")}</div>
											<div className="min-w-0 flex-1">
												<p className="truncate text-sm font-medium">{s.title}</p>
												<p className="text-xs text-muted-foreground">
													{minutes > 0 && minutes < 600 ? `${minutes} min · ` : ""}
													{s.exercises.length} exercises · {hard} hard sets
													{planned ? "" : " · not a routine day"}
												</p>
											</div>
											{prs > 0 && <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-brand-text">{prs} PR{prs === 1 ? "" : "s"}</span>}
											<ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
										</button>
										{isOpen && (
											<ul className="space-y-1.5 border-t border-border/60 px-3 py-2.5">
												{s.exercises.map((e, i) => {
													const measure = measureOf(getExercise(e.exerciseId), e.title);
													return (
														<li key={`${e.exerciseId}-${i}`} className="flex items-baseline gap-3 text-xs">
															<button type="button" onClick={() => go({ tab: "exercises", exercise: e.exerciseId, muscle: null })} className="w-40 shrink-0 truncate text-left font-medium hover:underline sm:w-56">
																{getExercise(e.exerciseId)?.name ?? e.title}
															</button>
															<span className="tabular min-w-0 flex-1 text-muted-foreground">
																{e.sets.filter(isWorking).map((x) => formatSet(x, unit, measure)).join(" · ")}
															</span>
														</li>
													);
												})}
											</ul>
										)}
									</li>
								);
							})}
						</ul>
					</div>
				))}
			</div>
			{weeksShown < weeks.length && (
				<button type="button" onClick={() => setWeeksShown((n) => n + PAGE)} className="w-full rounded-lg py-2 text-sm text-muted-foreground hover:bg-surface hover:text-foreground">
					Show earlier weeks
				</button>
			)}
		</Section>
	);
}
