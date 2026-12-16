"use client";

import { Button } from "@/components/ui/button";
import type { Insight } from "@/lib/progress/insights";
import { cn } from "@/lib/utils";
import { AlertTriangle, ArrowRight, Info, Sparkles, Trophy } from "lucide-react";

const TONE = {
	bad: { icon: AlertTriangle, className: "text-status-under", ring: "border-l-status-under" },
	warn: { icon: AlertTriangle, className: "text-brand-text", ring: "border-l-primary" },
	good: { icon: Trophy, className: "text-status-optimal", ring: "border-l-status-optimal" },
	info: { icon: Info, className: "text-status-growing", ring: "border-l-status-growing" },
} as const;

export function InsightCard({ insight, onAction }: { insight: Insight; onAction: (insight: Insight) => void }) {
	const t = TONE[insight.tone];
	const Icon = t.icon;
	const changesRoutine = insight.action?.kind === "move-first" || insight.action?.kind === "swap";
	return (
		<li className={cn("rounded-lg border border-l-[3px] bg-surface p-3", t.ring)}>
			<div className="flex gap-2.5">
				<Icon className={cn("mt-0.5 h-4 w-4 shrink-0", t.className)} aria-hidden />
				<div className="min-w-0 flex-1 space-y-1.5">
					<p className="text-sm font-medium leading-snug">{insight.title}</p>
					<p className="text-xs leading-relaxed text-muted-foreground">{insight.detail}</p>
					{insight.evidence.length > 0 && (
						<ul className="space-y-0.5 text-xs text-muted-foreground">
							{insight.evidence.map((e) => (
								<li key={e} className="flex gap-1.5">
									<span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-muted-foreground/60" />
									<span className="tabular">{e}</span>
								</li>
							))}
						</ul>
					)}
					{insight.action && (
						<Button size="sm" variant={changesRoutine ? "default" : "outline"} className="mt-1 h-auto min-h-7 max-w-full py-1 text-left text-xs whitespace-normal" onClick={() => onAction(insight)}>
							{changesRoutine ? <Sparkles className="h-3.5 w-3.5 shrink-0" /> : null}
							{insight.action.label}
							{!changesRoutine && <ArrowRight className="h-3.5 w-3.5" />}
						</Button>
					)}
				</div>
			</div>
		</li>
	);
}
