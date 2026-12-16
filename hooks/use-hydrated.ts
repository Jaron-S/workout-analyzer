"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False on the server and while the page hydrates, true afterwards. Gate markup that
 * depends on browser-only state (localStorage) behind it so hydration matches the server.
 */
export const useHydrated = () =>
	useSyncExternalStore(
		subscribe,
		() => true,
		() => false
	);
