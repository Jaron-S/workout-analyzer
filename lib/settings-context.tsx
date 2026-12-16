"use client";

import { useAccountSyncedState } from "@/hooks/use-account-synced-state";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { getSettingFromFirebase, saveSettingToFirebase } from "./firebase-storage";
import {
	loadClaudeApiKey,
	loadPushTarget,
	loadTrainingDefaults,
	saveClaudeApiKey,
	savePushTarget,
	saveTrainingDefaults,
} from "./storage";
import { DEFAULT_TRAINING_DEFAULTS } from "./training-defaults";
import type { PushTarget, TrainingDefaults } from "./types";
import type React from "react";
import { createContext, useContext } from "react";

interface SettingsContextType {
	defaults: TrainingDefaults;
	setDefaults: (value: TrainingDefaults | ((prev: TrainingDefaults) => TrainingDefaults)) => void;
	/** The user's Anthropic API key, kept only in this browser. Empty when not set. */
	claudeApiKey: string;
	setClaudeApiKey: (key: string) => void;
	/** Where the Push button sends routines: Hevy over its API, or a GymMane sync file. */
	pushTarget: PushTarget;
	setPushTarget: (target: PushTarget) => void;
}

const SettingsContext = createContext<SettingsContextType>({
	defaults: DEFAULT_TRAINING_DEFAULTS,
	setDefaults: () => {},
	claudeApiKey: "",
	setClaudeApiKey: () => {},
	pushTarget: "hevy",
	setPushTarget: () => {},
});

const local = { save: saveTrainingDefaults, load: loadTrainingDefaults };
const pushTargetLocal = { save: savePushTarget, load: loadPushTarget };
const pushTargetRemote = {
	save: (userId: string, value: PushTarget) => saveSettingToFirebase(userId, "pushTarget", value),
	load: (userId: string) => getSettingFromFirebase<PushTarget>(userId, "pushTarget"),
};

const remote = {
	save: (userId: string, value: TrainingDefaults) =>
		saveSettingToFirebase(userId, "trainingDefaults", value),
	load: (userId: string) => getSettingFromFirebase<TrainingDefaults>(userId, "trainingDefaults"),
};

export function SettingsProvider({ children }: { children: React.ReactNode }) {
	const [defaults, setDefaults] = useAccountSyncedState(
		"trainingDefaults",
		DEFAULT_TRAINING_DEFAULTS,
		local,
		remote
	);
	const [claudeApiKey, setClaudeApiKey] = usePersistedState<string>(
		"claudeApiKey",
		"",
		saveClaudeApiKey,
		loadClaudeApiKey
	);
	const [pushTarget, setPushTarget] = useAccountSyncedState<PushTarget>(
		"pushTarget",
		"hevy",
		pushTargetLocal,
		pushTargetRemote
	);
	return (
		<SettingsContext.Provider
			value={{ defaults, setDefaults, claudeApiKey, setClaudeApiKey, pushTarget, setPushTarget }}
		>
			{children}
		</SettingsContext.Provider>
	);
}

export const useSettings = () => useContext(SettingsContext);
