"use client";

import { useAuth } from "@/lib/auth-context";
import { subscribeToSetting } from "@/lib/firebase-storage";
import { useEffect, useState } from "react";

/**
 * One of the signed-in user's settings, kept live: undefined while loading or signed
 * out, null when unset. Used for what the GymMane bridge reports back.
 */
export function useLiveSetting<T>(name: string, enabled = true): T | null | undefined {
	const { user } = useAuth();
	const [value, setValue] = useState<T | null | undefined>(undefined);
	useEffect(() => {
		setValue(undefined);
		if (!user || !enabled) return;
		return subscribeToSetting<T>(user.uid, name, setValue, (error) => {
			console.error(`Failed to watch ${name}:`, error);
			setValue(null);
		});
	}, [user, name, enabled]);
	return value;
}
