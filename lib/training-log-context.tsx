"use client";

import { useHevy } from "./hevy-context";
import { loadLog, saveLog } from "./progress/store";
import { syncHevy, type SyncProgress } from "./progress/sync-hevy";
import { EMPTY_LOG, type TrainingLog } from "./progress/types";
import type React from "react";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type Status = "loading" | "idle" | "syncing" | "error";

interface TrainingLogContextType {
	log: TrainingLog;
	status: Status;
	progress: SyncProgress | null;
	error: string | null;
	/** Fetches what changed in Hevy since the last sync. */
	sync: () => Promise<void>;
	/** Throws the local copy away and downloads everything again. */
	resync: () => Promise<void>;
	/** True once a source is connected; the log can still be empty. */
	connected: boolean;
}

const TrainingLogContext = createContext<TrainingLogContextType>({
	log: EMPTY_LOG,
	status: "loading",
	progress: null,
	error: null,
	sync: async () => {},
	resync: async () => {},
	connected: false,
});

const AUTO_SYNC_AFTER_MS = 10 * 60_000;

export function TrainingLogProvider({ children }: { children: React.ReactNode }) {
	const { client } = useHevy();
	const [log, setLog] = useState<TrainingLog>(EMPTY_LOG);
	const [status, setStatus] = useState<Status>("loading");
	const [progress, setProgress] = useState<SyncProgress | null>(null);
	const [error, setError] = useState<string | null>(null);
	const logRef = useRef(log);
	logRef.current = log;
	const running = useRef<Promise<void> | null>(null);
	const loaded = useRef(false);

	useEffect(() => {
		loadLog()
			.then((stored) => setLog(stored))
			.catch((e) => console.error("Couldn't read the training log:", e))
			.finally(() => {
				loaded.current = true;
				setStatus("idle");
			});
	}, []);

	const runSync = useCallback(
		(from: () => TrainingLog) => {
			if (!client) return Promise.resolve();
			if (running.current) return running.current;
			setStatus("syncing");
			setError(null);
			setProgress(null);
			const job = syncHevy(client, from(), setProgress)
				.then(async (next) => {
					setLog(next);
					setStatus("idle");
					await saveLog(next).catch((e) => console.error("Couldn't save the training log:", e));
				})
				.catch((e) => {
					setError(e instanceof Error ? e.message : String(e));
					setStatus("error");
				})
				.finally(() => {
					running.current = null;
					setProgress(null);
				});
			running.current = job;
			return job;
		},
		[client]
	);

	const sync = useCallback(() => runSync(() => logRef.current), [runSync]);
	const resync = useCallback(() => runSync(() => EMPTY_LOG), [runSync]);

	// Sync when the app opens and when it comes back into focus after a while.
	useEffect(() => {
		if (!client || status === "loading") return;
		const stale = () => {
			const at = logRef.current.syncedAt;
			return !at || Date.now() - new Date(at).getTime() > AUTO_SYNC_AFTER_MS;
		};
		if (stale()) sync();
		const onFocus = () => document.visibilityState === "visible" && stale() && sync();
		document.addEventListener("visibilitychange", onFocus);
		return () => document.removeEventListener("visibilitychange", onFocus);
		// status only matters for the first run, after the stored log loads.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [client, status === "loading", sync]);

	return (
		<TrainingLogContext.Provider value={{ log, status, progress, error, sync, resync, connected: Boolean(client) }}>
			{children}
		</TrainingLogContext.Provider>
	);
}

export const useTrainingLog = () => useContext(TrainingLogContext);
