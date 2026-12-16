"use client";

import type { Session } from "@/lib/progress/types";
import { addDays, dayKey, monthLabel, parseDay, sessionDay, shortDate, weekOf } from "@/lib/progress/weeks";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

const DAYS = ["Mon", "", "Wed", "", "Fri", "", ""];

/**
 * A year of training days, one square each, like a contribution graph.
 * Amber steps by the number of hard sets that day; gaps show breaks.
 */
export function CalendarHeatmap({
	sessions,
	today,
	weeks = 53,
	hardSetsBySession,
	onSelectDay,
}: {
	sessions: Session[];
	today: string;
	weeks?: number;
	hardSetsBySession: Map<string, number>;
	onSelectDay?: (day: string) => void;
}) {
	const [hover, setHover] = useState<string | null>(null);
	// On a narrow screen the year scrolls; start at the most recent weeks.
	const scroller = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const el = scroller.current;
		if (el) el.scrollLeft = el.scrollWidth;
	}, []);
	const byDay = useMemo(() => {
		const m = new Map<string, { sets: number; titles: string[] }>();
		for (const s of sessions) {
			const d = sessionDay(s.start);
			const e = m.get(d) ?? { sets: 0, titles: [] };
			e.sets += hardSetsBySession.get(s.id) ?? 0;
			e.titles.push(s.title);
			m.set(d, e);
		}
		return m;
	}, [sessions, hardSetsBySession]);

	const start = addDays(weekOf(today), -(weeks - 1) * 7);
	const cols = Array.from({ length: weeks }, (_, i) => addDays(start, i * 7));
	const level = (sets: number) => (sets === 0 ? 1 : sets < 15 ? 1 : sets < 22 ? 2 : 3);
	const fill = ["var(--muted)", "color-mix(in oklch, var(--primary) 45%, var(--muted))", "color-mix(in oklch, var(--primary) 72%, var(--muted))", "var(--primary)"];
	const hovered = hover ? byDay.get(hover) : undefined;
	const total = cols.reduce((n, w) => n + Array.from({ length: 7 }, (_, d) => byDay.has(addDays(w, d))).filter(Boolean).length, 0);

	return (
		<div className="space-y-2">
			<div ref={scroller} className="overflow-x-auto pb-1">
				{/* Columns share the width, so a year fits the card; squares stay square. */}
				<div className="grid min-w-[480px] gap-[2px]" style={{ gridTemplateColumns: `auto repeat(${weeks}, minmax(0, 1fr))` }}>
					<span />
					{cols.map((w, i) => {
						const first = parseDay(w).getDate() <= 7;
						return (
							<span key={w} className="h-3 overflow-visible text-[10px] leading-3 whitespace-nowrap text-muted-foreground">
								<span className="block w-0">{first && i < weeks - 2 ? monthLabel(w).split(" ")[0] : ""}</span>
							</span>
						);
					})}
					{DAYS.map((label, d) => (
						<Row key={d} label={label}>
							{cols.map((w) => {
								const day = addDays(w, d);
								const entry = byDay.get(day);
								const future = day > today;
								return (
									<button
										key={day}
										type="button"
										disabled={future}
										onMouseEnter={() => setHover(day)}
										onMouseLeave={() => setHover(null)}
										onFocus={() => setHover(day)}
										onClick={() => entry && onSelectDay?.(day)}
										className="aspect-square w-full rounded-[2px] disabled:opacity-0"
										style={{
											background: entry ? fill[level(entry.sets)] : fill[0],
											outline: hover === day ? "1.5px solid var(--foreground)" : undefined,
										}}
										aria-label={`${shortDate(day, today)}: ${entry ? `${entry.titles.join(", ")}, ${entry.sets} hard sets` : "rest"}`}
									/>
								);
							})}
						</Row>
					))}
				</div>
			</div>
			<p className="min-h-4 text-xs text-muted-foreground">
				{hover ? (
					<>
						<span className="font-medium text-foreground">{shortDate(hover, today)}</span>
						{hovered ? ` · ${hovered.titles.join(", ")} · ${hovered.sets} hard sets` : " · rest day"}
					</>
				) : (
					<>
						<span className="tabular font-medium text-foreground">{total}</span> workouts in the last {weeks === 53 ? "year" : `${weeks} weeks`}
					</>
				)}
			</p>
		</div>
	);
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
	return (
		<>
			<span className="flex items-center pr-1.5 text-[10px] leading-none text-muted-foreground">{label}</span>
			{children}
		</>
	);
}

export const todayKey = () => dayKey(new Date());
