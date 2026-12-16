// Training weeks in the user's local time, Monday first.

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD of a date in local time. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parseDay = (key: string) => {
	const [y, m, d] = key.split("-").map(Number);
	return new Date(y, m - 1, d);
};

/** The local day a session started on. */
export const sessionDay = (startIso: string) => dayKey(new Date(startIso));

/** The Monday of the week holding this day, as YYYY-MM-DD. */
export function weekOf(day: string | Date): string {
	const d = typeof day === "string" ? parseDay(day) : new Date(day.getFullYear(), day.getMonth(), day.getDate());
	const back = (d.getDay() + 6) % 7;
	d.setDate(d.getDate() - back);
	return dayKey(d);
}

export function addDays(key: string, days: number): string {
	const d = parseDay(key);
	d.setDate(d.getDate() + days);
	return dayKey(d);
}

/** Every week from the first to the last, inclusive, so empty weeks show. */
export function weekRange(first: string, last: string): string[] {
	const out: string[] = [];
	for (let w = weekOf(first); w <= last; w = addDays(w, 7)) out.push(w);
	return out;
}

export const daysBetween = (a: string, b: string) =>
	Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86_400_000);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "3 Mar" or, outside the current year, "3 Mar 2025". */
export function shortDate(key: string, today = dayKey(new Date())): string {
	const d = parseDay(key);
	const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
	return key.slice(0, 4) === today.slice(0, 4) ? base : `${base} ${d.getFullYear()}`;
}

export const monthLabel = (key: string) => {
	const d = parseDay(key);
	return `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
};
