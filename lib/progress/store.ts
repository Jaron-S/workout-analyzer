"use client";

// The training log lives in IndexedDB on this device: years of workouts are
// too big for localStorage, and Hevy is the source of truth anyway.

import { EMPTY_LOG, type TrainingLog } from "./types";

const DB = "setsmith-progress";
const STORE = "kv";
const KEY = "log";

function open(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB, 1);
		req.onupgradeneeded = () => req.result.createObjectStore(STORE);
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest): Promise<T> {
	return open().then(
		(db) =>
			new Promise<T>((resolve, reject) => {
				const tx = db.transaction(STORE, mode);
				const req = fn(tx.objectStore(STORE));
				tx.oncomplete = () => {
					db.close();
					resolve(req.result as T);
				};
				tx.onerror = tx.onabort = () => {
					db.close();
					reject(tx.error ?? req.error);
				};
			})
	);
}

export async function loadLog(): Promise<TrainingLog> {
	if (typeof indexedDB === "undefined") return EMPTY_LOG;
	const value = await run<TrainingLog | undefined>("readonly", (s) => s.get(KEY));
	return value ?? EMPTY_LOG;
}

export function saveLog(log: TrainingLog): Promise<void> {
	return run<void>("readwrite", (s) => s.put(log, KEY));
}

export function clearLog(): Promise<void> {
	return run<void>("readwrite", (s) => s.delete(KEY));
}
