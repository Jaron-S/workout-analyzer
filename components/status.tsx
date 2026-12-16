import { TIER_CLASSES, TONE_CLASSES, ZONES, type Tone, type VolumeZone } from "@/lib/design";
import type { ExerciseTier } from "@/lib/exercise-rankings";
import type { PriorityTier, VolumeLandmark } from "@/lib/types";
import { cn } from "@/lib/utils";

export function TierBadge({ tier, className }: { tier: PriorityTier; className?: string }) {
	return (
		<span
			className={cn(
				"inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1.5 text-[11px] font-bold leading-none",
				TIER_CLASSES[tier],
				className
			)}
			title={`${tier}-tier priority`}
		>
			{tier}
		</span>
	);
}

/** An exercise's tier for a muscle; S+ looks like S with a ring. */
export function ExerciseTierBadge({ tier, muscle, className }: { tier: ExerciseTier; muscle?: string; className?: string }) {
	return (
		<span
			className={cn(
				"inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md px-1 text-[11px] font-bold leading-none",
				TIER_CLASSES[tier === "S+" ? "S" : tier],
				tier === "S+" && "ring-2 ring-primary/35",
				className
			)}
			title={`${tier} tier${muscle ? ` for ${muscle}` : ""}`}
		>
			{tier}
		</span>
	);
}

export function ToneBadge({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
	const t = TONE_CLASSES[tone];
	return (
		<span
			className={cn(
				"inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
				t.soft,
				t.text,
				className
			)}
		>
			<span className={cn("h-1.5 w-1.5 rounded-full", t.fill)} />
			{children}
		</span>
	);
}

export function ZoneBadge({ zone, className }: { zone: VolumeZone; className?: string }) {
	return (
		<ToneBadge tone={ZONES[zone].tone} className={className}>
			{ZONES[zone].label}
		</ToneBadge>
	);
}

/**
 * Weekly sets against a muscle's landmarks. The MEV to MAV range is shaded
 * on the track, the MAV sweet spot stronger, with ticks at MV and MRV. The
 * current volume is a frosted-glass fill, tinted by status, so the ranges
 * stay visible through it: at a glance you can see how many sets you could
 * move and still land in range. A solid edge marks the exact value.
 */
export function VolumeBar({
	sets,
	landmarks,
	tone,
	target,
	marker,
	markerLabel,
	className,
}: {
	sets: number;
	landmarks: VolumeLandmark;
	tone: Tone;
	/** Highlight a different target range (e.g. a tier's goal) instead of MEV to MAV. */
	target?: [number, number];
	/** A second value marked with a tick: the plan, or what was actually done. */
	marker?: number;
	markerLabel?: string;
	className?: string;
}) {
	const max = Math.max(landmarks.mrv * 1.15, sets * 1.05, (marker ?? 0) * 1.05);
	const pct = (n: number) => `${Math.min(100, (n / max) * 100)}%`;
	const [bandMin, bandMax] = target ?? [landmarks.mev, landmarks.mav_max];
	const t = TONE_CLASSES[tone];
	return (
		<div className={cn("relative h-3.5 w-full overflow-hidden rounded-full bg-muted", className)}>
			<div
				className={cn("absolute inset-y-0", target ? "bg-status-optimal/40" : "bg-status-optimal/20")}
				style={{ left: pct(bandMin), width: `calc(${pct(bandMax)} - ${pct(bandMin)})` }}
			/>
			{!target && (
				<div
					className="absolute inset-y-0 bg-status-optimal/45"
					style={{ left: pct(landmarks.mav_min), width: `calc(${pct(landmarks.mav_max)} - ${pct(landmarks.mav_min)})` }}
				/>
			)}
			{[landmarks.mv, landmarks.mrv].map((n) => (
				<div key={n} className="absolute inset-y-0 w-px bg-foreground/30" style={{ left: pct(n) }} />
			))}
			{sets > 0 && (
				<div
					className={cn(
						"absolute inset-y-0 left-0 rounded-l-full border-r-[3px] backdrop-blur-[2px] transition-[width] duration-500 ease-out",
						"bg-gradient-to-b from-white/30 to-white/5 shadow-[inset_0_1px_0_rgb(255_255_255/0.35),inset_0_0_0_1px_rgb(255_255_255/0.12)] dark:from-white/12 dark:to-white/[0.02]",
						t.edge
					)}
					style={{ width: pct(sets) }}
				>
					<div className={cn("absolute inset-0", t.glass)} />
				</div>
			)}
			{marker !== undefined && marker > 0 && (
				<div
					className="absolute -inset-y-px w-[3px] -translate-x-1/2 rounded-full bg-foreground shadow-[0_0_0_1.5px_var(--card)]"
					style={{ left: pct(marker) }}
					title={markerLabel}
				/>
			)}
		</div>
	);
}

export function VolumeLegend({ className, actual }: { className?: string; actual?: boolean }) {
	return (
		<div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground", className)}>
			<span className="inline-flex items-center gap-1.5">
				<span className="h-2 w-4 rounded-sm bg-status-optimal/45" />
				Sweet spot (MAV)
			</span>
			<span className="inline-flex items-center gap-1.5">
				<span className="h-2 w-4 rounded-sm bg-status-optimal/20" />
				Productive (MEV+)
			</span>
			<span className="inline-flex items-center gap-1.5">
				<span className="h-3 w-px bg-foreground/40" />
				Maintenance (MV) / limit (MRV)
			</span>
			{actual && (
				<span className="inline-flex items-center gap-1.5">
					<span className="h-3 w-[3px] rounded-full bg-foreground" />
					Actually doing (last 4 weeks)
				</span>
			)}
		</div>
	);
}
