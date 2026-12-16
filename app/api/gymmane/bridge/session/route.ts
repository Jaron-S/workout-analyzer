import { Firestore, Session } from "@/lib/connector/firebase-rest";
import { json, serverConnection } from "@/lib/connector/oauth";
import { unseal } from "@/lib/connector/seal";
import { BRIDGE_SETTING, type BridgeInfo } from "@/lib/gymmane/bridge";

// The bridge trades its long-lived token for a short-lived Firebase ID token
// about once an hour, then talks to Firestore directly: that keeps its frequent
// checks off this server. Firestore's security rules apply to the ID token, so
// the bridge reaches only its own user's data.

export async function POST(request: Request) {
	const bearer = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
	const token = unseal(bearer, "bridge");
	if (!token) return json({ error: "Invalid bridge token. Make a new one in Setsmith's settings." }, 401);

	const session = new Session(serverConnection(), token.rt);
	let idToken: string;
	try {
		idToken = await session.token();
	} catch {
		return json({ error: "The Setsmith sign-in behind this token has expired. Make a new token in Setsmith's settings." }, 401);
	}

	const doc = await new Firestore(session).get(`users/${token.uid}/settings/${BRIDGE_SETTING}`);
	const info = doc?.data.value as BridgeInfo | undefined;
	if (info?.id !== token.id) {
		return json({ error: "This bridge token was replaced or disconnected in Setsmith's settings." }, 401);
	}

	const { projectId } = serverConnection();
	// Firebase ID tokens last an hour.
	return json({ idToken, expiresIn: 3600, uid: token.uid, projectId });
}
