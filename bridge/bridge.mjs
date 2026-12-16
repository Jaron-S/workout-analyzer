// Setsmith -> GymMane bridge.
//
// Runs next to a GymMane sync folder (the one Syncthing shares with the phone,
// or a GymMane server's data/sync). When you press Push in Setsmith, the routine
// is stored in your account; this bridge notices within seconds, writes it into
// the folder as a GymMane sync file, and tells Setsmith it was delivered. It only
// makes outgoing requests: nothing on your network is opened.
//
// Environment:
//   SETSMITH_BRIDGE_TOKEN  from Setsmith > Settings > GymMane bridge (required)
//   SETSMITH_URL           default https://setsmith.netlify.app
//   SYNC_DIR               default /sync
//   POLL_SECONDS           default 10

import { readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { decodeFields, encode, FILE_PREFIX, syncFile } from "./lib.mjs";

const VERSION = "1.0.0";
const TOKEN = (process.env.SETSMITH_BRIDGE_TOKEN ?? "").trim();
const SITE = (process.env.SETSMITH_URL ?? "https://setsmith.netlify.app").replace(/\/+$/, "");
const SYNC_DIR = process.env.SYNC_DIR ?? "/sync";
const POLL_MS = Math.max(5, Number(process.env.POLL_SECONDS ?? 10)) * 1000;
const HEARTBEAT_MS = 5 * 60_000;
// Written again with a fresh stamp a minute later: GymMane (before 2.9.0) and its
// server prefer whichever copy is newer, so this covers a phone that backed up in between.
const REWRITE_MS = 60_000;

const log = (...a) => console.log(new Date().toISOString(), ...a);

if (!TOKEN) {
	console.error("SETSMITH_BRIDGE_TOKEN is not set. Make one in Setsmith > Settings > GymMane bridge.");
	process.exit(1);
}

let session = null; // { idToken, uid, projectId, expiresAt }
let lastHeartbeat = 0;
let rewrite = null; // { id, at, state }

async function getSession() {
	if (session && Date.now() < session.expiresAt) return session;
	const res = await fetch(`${SITE}/api/gymmane/bridge/session`, {
		method: "POST",
		headers: { Authorization: `Bearer ${TOKEN}` },
	});
	const body = await res.json().catch(() => ({}));
	if (res.status === 401) {
		const err = new Error(body.error ?? "Bridge token rejected.");
		err.fatal = true;
		throw err;
	}
	if (!res.ok) throw new Error(`Setsmith ${res.status}: ${body.error ?? res.statusText}`);
	session = { ...body, expiresAt: Date.now() + (body.expiresIn - 120) * 1000 };
	return session;
}

async function firestore(path, init = {}) {
	const s = await getSession();
	const url = `https://firestore.googleapis.com/v1/projects/${s.projectId}/databases/(default)/documents/users/${s.uid}/settings/${path}`;
	const res = await fetch(url, {
		...init,
		headers: { Authorization: `Bearer ${s.idToken}`, "Content-Type": "application/json", ...init.headers },
	});
	if (res.status === 401) session = null; // expired early: sign in again next time
	if (res.status === 404) return null;
	const body = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(`Firestore ${res.status}: ${body.error?.message ?? res.statusText}`);
	return body;
}

/** Updates fields inside a setting's value, only if the setting still exists. */
const patchValue = (setting, fields) =>
	firestore(
		`${setting}?${[...Object.keys(fields).map((k) => `updateMask.fieldPaths=value.${k}`), "currentDocument.exists=true"].join("&")}`,
		{ method: "PATCH", body: JSON.stringify({ fields: { value: { mapValue: { fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, encode(v)])) } } } }) }
	);

async function writeSyncFile(state) {
	const file = syncFile(state);
	const tmp = join(SYNC_DIR, `.${file.name}.tmp`);
	await writeFile(tmp, file.bytes);
	await rename(tmp, join(SYNC_DIR, file.name)); // GymMane never sees a half-written file
	// GymMane reads only each device's newest file, so older ones just clutter the folder.
	for (const name of await readdir(SYNC_DIR)) {
		if (name.startsWith(FILE_PREFIX) && name !== file.name) await rm(join(SYNC_DIR, name), { force: true });
	}
	return file.name;
}

async function tick() {
	if (Date.now() - lastHeartbeat > HEARTBEAT_MS) {
		await patchValue("gymmaneBridge", { lastSeen: new Date().toISOString(), version: VERSION });
		lastHeartbeat = Date.now();
	}

	const doc = await firestore("gymmanePush");
	const push = doc ? decodeFields(doc.fields ?? {}).value : null;
	if (push?.id && !push.delivered) {
		const name = await writeSyncFile(push.state);
		await patchValue("gymmanePush", { delivered: { at: new Date().toISOString(), fileName: name } });
		rewrite = { id: push.id, at: Date.now() + REWRITE_MS, state: push.state };
		log(`Delivered "${push.routineName}" as ${name}`);
		return;
	}
	if (rewrite && Date.now() >= rewrite.at) {
		if (push?.id === rewrite.id) await writeSyncFile(rewrite.state);
		rewrite = null;
	}
}

log(`Setsmith bridge ${VERSION}: watching ${SITE} for pushes, writing to ${SYNC_DIR}`);
let failures = 0;
for (;;) {
	try {
		await tick();
		if (failures) log("Back online.");
		failures = 0;
	} catch (e) {
		if (e.fatal) {
			console.error(e.message);
			process.exit(1); // restart: unless-stopped retries; a revoked token keeps failing visibly in the logs
		}
		failures++;
		// Log the first failure and then every 30th, to stay quiet through outages.
		if (failures === 1 || failures % 30 === 0) log(`Check failed (${failures}x): ${e.message}`);
	}
	await new Promise((r) => setTimeout(r, POLL_MS * Math.min(6, 1 + Math.floor(failures / 3))));
}
