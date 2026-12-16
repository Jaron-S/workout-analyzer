import { Firestore, Session } from "@/lib/connector/firebase-rest";
import { json, serverConnection } from "@/lib/connector/oauth";
import { seal } from "@/lib/connector/seal";
import { BRIDGE_SETTING, type BridgeInfo } from "@/lib/gymmane/bridge";
import { randomBytes } from "node:crypto";

// Makes a GymMane bridge token for the signed-in user, called from Settings.
// Like the Claude connector's tokens it is sealed (encrypted and authenticated),
// so the server keeps no token database. Its id is saved as the user's
// gymmaneBridge setting: making a new token replaces the id and so revokes the
// old one, and deleting the setting disconnects the bridge.

export async function POST(request: Request) {
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const refreshToken = typeof body?.refresh_token === "string" ? body.refresh_token : "";
	const uid = typeof body?.uid === "string" ? body.uid : "";

	const session = new Session(serverConnection(), refreshToken);
	try {
		await session.token();
	} catch {
		return json({ error: "Your sign-in has expired. Sign in again and retry." }, 401);
	}
	if (session.uid !== uid) return json({ error: "Signed-in account mismatch. Sign in again and retry." }, 401);

	const id = randomBytes(9).toString("base64url");
	const info: BridgeInfo = { id, createdAt: new Date().toISOString() };
	await new Firestore(session).set(`users/${uid}/settings/${BRIDGE_SETTING}`, {
		value: info,
		updatedAt: info.createdAt,
	});
	return json({ token: seal({ t: "bridge", rt: refreshToken, uid, id }) });
}
