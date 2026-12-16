"use client";

import { Card } from "@/components/ui/card";
import type { ExerciseProgress, Trend, TrendTag } from "@/lib/progress/exercises";
import { formatScore, formatSet, scoreLabel } from "@/lib/progress/format";
import type { WeightUnit } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ArrowRight, ChevronLeft, Clock, Pause, Sparkle, TrendingDown, TrendingUp } from "lucide-react";
import type React from "react";

export { formatScore, formatSet, scoreLabel };

const TREND: Record<TrendTag, { label: string; icon: typeof TrendingUp; className: string }> = {
	gaining: { label: "Gaining", icon: TrendingUp, className: "text-status-optimal bg-status-optimal/12" },
	steady: { label: "Steady", icon: ArrowRight, className: "text-foreground/80 bg-muted" },
	stalled: { label: "Stalled", icon: Pause, className: "text-brand-text bg-primary/12" },
	declining: { label: "Declining", icon: TrendingDown, className: "text-status-under bg-status-under/12" },
	inactive: { label: "Not recently", icon: Clock, className: "text-muted-foreground bg-muted/60" },
	new: { label: "Building", icon: Sparkle, className: "text-muted-foreground bg-muted/60" },
};

export function TrendBadge({ trend, compact, className }: { trend: Trend; compact?: boolean; className?: string }) {
	const t = TREND[trend.tag];
	const Icon = t.icon;
	const pct = trend.pctPer4Weeks;
	return (
		<span
			className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", t.className, className)}
			title={trend.evidence}
		>
			<Icon className="h-3 w-3" />
			{t.label}
			{!compact && pct !== null && (trend.tag === "gaining" || trend.tag === "declining") && (
				<span className="tabular opacity-80">
					{pct > 0 ? "+" : ""}
					{pct.toFixed(1)}%/mo
				</span>
			)}
		</span>
	);
}

export function Stat({
	label,
	value,
	sub,
	tone,
	className,
}: {
	label: string;
	value: React.ReactNode;
	sub?: React.ReactNode;
	tone?: "good" | "bad" | "brand";
	className?: string;
}) {
	return (
		<div className={cn("rounded-lg bg-surface px-3 py-2.5", className)}>
			<div
				className={cn(
					"text-xl font-semibold tracking-tight",
					tone === "good" && "text-status-optimal",
					tone === "bad" && "text-status-under",
					tone === "brand" && "text-brand-text"
				)}
			>
				{value}
			</div>
			<div className="text-[11px] leading-tight text-muted-foreground">{label}</div>
			{sub && <div className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{sub}</div>}
		</div>
	);
}

export function Section({
	title,
	subtitle,
	action,
	children,
	className,
}: {
	title: React.ReactNode;
	subtitle?: React.ReactNode;
	action?: React.ReactNode;
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<Card className={cn("gap-4 p-4 sm:p-5", className)}>
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<h3 className="font-semibold">{title}</h3>
					{subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
				</div>
				{action}
			</div>
			{children}
		</Card>
	);
}

export function BackButton({ onClick, label }: { onClick: () => void; label: string }) {
	return (
		<button type="button" onClick={onClick} className="-ml-1 inline-flex items-center gap-0.5 text-sm text-muted-foreground hover:text-foreground">
			<ChevronLeft className="h-4 w-4" />
			{label}
		</button>
	);
}

/** A small segmented control for ranges and filters. */
export function Segmented<T extends string>({
	value,
	options,
	onChange,
	className,
}: {
	value: T;
	options: { value: T; label: string }[];
	onChange: (value: T) => void;
	className?: string;
}) {
	return (
		<div className={cn("inline-flex shrink-0 rounded-lg bg-muted p-0.5", className)} role="tablist">
			{options.map((o) => (
				<button
					key={o.value}
					type="button"
					role="tab"
					aria-selected={value === o.value}
					onClick={() => onChange(o.value)}
					className={cn(
						"rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
						value === o.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
					)}
				>
					{o.label}
				</button>
			))}
		</div>
	);
}

export const lastSetsLine = (p: ExerciseProgress, unit: WeightUnit) => {
	const last = p.sessions[p.sessions.length - 1];
	return last ? last.workingSets.map((s) => formatSet(s, unit, p.measure)).join(", ") : "";
};
