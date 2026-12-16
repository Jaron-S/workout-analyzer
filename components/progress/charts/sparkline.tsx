import { cn } from "@/lib/utils";

/** A tiny trend line with its last point marked. No axes: the number beside it carries the value. */
export function Sparkline({
	values,
	width = 88,
	height = 28,
	className,
	label,
}: {
	values: number[];
	width?: number;
	height?: number;
	className?: string;
	label?: string;
}) {
	if (values.length < 2) return <div style={{ width, height }} className={className} aria-hidden />;
	const min = Math.min(...values);
	const max = Math.max(...values);
	const pad = 3;
	const x = (i: number) => pad + (i / (values.length - 1)) * (width - pad * 2);
	const y = (v: number) => (max === min ? height / 2 : pad + (1 - (v - min) / (max - min)) * (height - pad * 2));
	const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
	const last = values.length - 1;
	return (
		<svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn("shrink-0 overflow-visible", className)} role="img" aria-label={label}>
			<path d={d} fill="none" stroke="var(--primary)" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
			<circle cx={x(last)} cy={y(values[last])} r={2.75} fill="var(--primary)" stroke="var(--card)" strokeWidth={1.5} />
		</svg>
	);
}
