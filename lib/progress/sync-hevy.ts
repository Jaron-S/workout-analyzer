// Brings the training log up to date with Hevy: everything on the first
// sync, then only what changed, through Hevy's change feed.

import { HevyError, type HevyClient } from "../hevy/client";
import { applyHevyEvents, bodyFromHevy, mergeBody, sessionFromHevy, upsertSessions } from "./normalize-hevy";
import type { BodyMetric, Session, TrainingLog } from "./types";

export interface SyncProgress {
	done: number;
	total: number | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retries rate limits and network blips with backoff; other errors fail at once. */
async function retry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
	for (let i = 0; ; i++) {
		try {
			return await fn();
		} catch (error) {
			const retriable = !(error instanceof HevyError) || error.status === 429 || error.status >= 500;
			if (!retriable || i >= attempts - 1) throw error;
			await sleep(800 * 2 ** i);
		}
	}
}

/** Runs tasks a few at a time. */
async function pool<T>(items: number[], size: number, fn: (item: number) => Promise<T>): Promise<T[]> {
	const out: T[] = new Array(items.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(size, items.length) }, async () => {
			while (next < items.length) {
				const i = next++;
				out[i] = await fn(items[i]);
			}
		})
	);
	return out;
}

async function allBody(client: HevyClient, known: BodyMetric[]): Promise<BodyMetric[]> {
	// Newest first: stop once a page holds only dates already known.
	const knownDates = new Set(known.map((b) => b.date));
	const out: BodyMetric[] = [];
	for (let page = 1; ; page++) {
		const res = await retry(() => client.getBodyMeasurementsPage(page));
		const items = res.items.map(bodyFromHevy);
		out.push(...items);
		if (page >= res.pageCount || (knownDates.size && items.every((b) => knownDates.has(b.date)))) return out;
	}
}

export async function syncHevy(
	client: HevyClient,
	previous: TrainingLog,
	onProgress?: (p: SyncProgress) => void
): Promise<TrainingLog> {
	const startedAt = new Date().toISOString();
	let log = previous;

	if (previous.syncedAt && previous.sessions.length > 0) {
		// A minute of overlap so nothing saved during the last sync is missed.
		const since = new Date(new Date(previous.syncedAt).getTime() - 60_000).toISOString();
		const first = await retry(() => client.getWorkoutEventsPage(since, 1));
		const pages = Array.from({ length: Math.max(0, first.pageCount - 1) }, (_, i) => i + 2);
		onProgress?.({ done: 1, total: first.pageCount });
		let done = 1;
		const rest = await pool(pages, 3, async (p) => {
			const page = await retry(() => client.getWorkoutEventsPage(since, p));
			onProgress?.({ done: ++done, total: first.pageCount });
			return page.items;
		});
		// Pages come newest first; apply oldest first so the latest change wins.
		const events = [first.items, ...rest].flat().reverse();
		log = applyHevyEvents(log, events);
	} else {
		const first = await retry(() => client.getWorkoutsPage(1));
		const total = first.pageCount;
		let done = 1;
		onProgress?.({ done, total });
		const pages = Array.from({ length: Math.max(0, total - 1) }, (_, i) => i + 2);
		const rest = await pool(pages, 3, async (p) => {
			const page = await retry(() => client.getWorkoutsPage(p));
			onProgress?.({ done: ++done, total });
			return page.items;
		});
		const sessions: Session[] = [first.items, ...rest].flat().map(sessionFromHevy);
		log = { ...log, sessions: upsertSessions([], sessions) };
	}

	const body = await allBody(client, log.body);
	return { ...log, body: mergeBody(log.body, body), syncedAt: startedAt };
}
