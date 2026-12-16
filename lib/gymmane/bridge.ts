import type { GymManeExport } from "./build";

// The GymMane bridge: a small container next to the user's GymMane sync folder
// (bridge/ in this repository). Pressing Push stores the routine in the user's
// account as the `gymmanePush` setting; the bridge, signed in with its bridge
// token, sees it within seconds, writes the sync file into the folder and marks
// the push delivered. The bridge only makes outgoing requests, so nothing on the
// user's network is exposed. Shared by the app, the API routes and the tests.

export const BRIDGE_SETTING = "gymmaneBridge";
export const PUSH_SETTING = "gymmanePush";

/** users/{uid}/settings/gymmaneBridge: the current bridge token, and what the bridge reports. */
export interface BridgeInfo {
	/** Matches the token's id; a new token replaces it, which revokes the old one. */
	id: string;
	createdAt: string;
	/** Last time the bridge checked in, every few minutes while it runs. */
	lastSeen?: string;
	version?: string;
}

/** users/{uid}/settings/gymmanePush: the latest push, until the bridge delivers it. */
export interface PushRequest {
	id: string;
	routineName: string;
	/** The partial GymMane state to merge: routines and custom exercises. The bridge stamps the ledger itself. */
	state: GymManeExport["state"];
	createdAt: string;
	delivered?: { at: string; fileName: string };
}

export const newPushRequest = (routineName: string, exp: GymManeExport): PushRequest => ({
	id: crypto.randomUUID(),
	routineName,
	state: exp.state,
	createdAt: new Date().toISOString(),
});

/** A bridge counts as online if it checked in within this long; it checks in every 5 minutes. */
export const BRIDGE_ONLINE_MS = 12 * 60_000;

export const bridgeOnline = (info: BridgeInfo | null, now = Date.now()) =>
	Boolean(info?.lastSeen && now - Date.parse(info.lastSeen) < BRIDGE_ONLINE_MS);

/** The compose service a user adds next to GymMane. */
export const bridgeCompose = (syncFolder = "./gymmane-data/sync") => `  setsmith-bridge:
    build: https://github.com/Jaron-S/workout-analyzer.git#main:bridge
    container_name: setsmith-bridge
    restart: unless-stopped
    user: "1000:1000"
    environment:
      SETSMITH_BRIDGE_TOKEN: \${SETSMITH_BRIDGE_TOKEN}
    volumes:
      - ${syncFolder}:/sync`;
