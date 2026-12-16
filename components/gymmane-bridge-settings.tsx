"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth-context";
import { deleteSettingFromFirebase } from "@/lib/firebase-storage";
import { BRIDGE_SETTING, bridgeCompose, bridgeOnline, type BridgeInfo } from "@/lib/gymmane/bridge";
import { useLiveSetting } from "@/lib/gymmane/use-live-setting";
import { formatDistanceToNow } from "date-fns";
import { Check, Copy, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

/** Settings > Push routines to > GymMane: set up the bridge that delivers pushes automatically. */
export function GymManeBridgeSettings() {
	const { user, isConfigured } = useAuth();
	const info = useLiveSetting<BridgeInfo>(BRIDGE_SETTING);
	const [token, setToken] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	if (!isConfigured) return null;
	if (!user) {
		return (
			<p className="text-sm text-status-maintain">
				Sign in to push automatically: a small bridge on your server then drops each push into GymMane&rsquo;s
				folder for you.
			</p>
		);
	}

	const makeToken = async () => {
		setBusy(true);
		try {
			const res = await fetch("/api/gymmane/bridge/token", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ uid: user.uid, refresh_token: user.refreshToken }),
			});
			const body = await res.json();
			if (!res.ok) throw new Error(body.error ?? res.statusText);
			setToken(body.token);
		} catch (e) {
			toast.error("Couldn't make a bridge token", { description: e instanceof Error ? e.message : String(e) });
		} finally {
			setBusy(false);
		}
	};

	const disconnect = async () => {
		await deleteSettingFromFirebase(user.uid, BRIDGE_SETTING);
		setToken(null);
		toast.success("Bridge disconnected", { description: "Its token no longer works." });
	};

	return (
		<div className="space-y-3 rounded-md border border-border p-3">
			<div className="flex items-center justify-between gap-2">
				<p className="text-sm font-medium">Automatic delivery</p>
				<BridgeStatus info={info} />
			</div>
			{!info && !token && (
				<p className="text-sm text-muted-foreground">
					Run the Setsmith bridge next to your GymMane sync folder and Push puts routines straight into it. It
					only makes outgoing requests, so nothing on your network is opened.
				</p>
			)}
			{token && <TokenSetup token={token} />}
			<div className="flex flex-wrap gap-2">
				<Button size="sm" variant={info ? "outline" : "default"} onClick={makeToken} disabled={busy}>
					{busy && <Loader2 className="h-4 w-4 animate-spin" />}
					{info ? "Make a new token" : "Set up the bridge"}
				</Button>
				{info && (
					<Button size="sm" variant="ghost" onClick={disconnect}>
						Disconnect
					</Button>
				)}
			</div>
			{info && !token && (
				<p className="text-xs text-muted-foreground">A new token replaces the old one, which stops working.</p>
			)}
		</div>
	);
}

function BridgeStatus({ info }: { info: BridgeInfo | null | undefined }) {
	if (info === undefined) return <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />;
	if (!info) return <span className="text-xs text-muted-foreground">Not set up</span>;
	if (bridgeOnline(info))
		return <span className="text-xs text-status-optimal">Connected · checked in {formatDistanceToNow(new Date(info.lastSeen!))} ago</span>;
	if (info.lastSeen)
		return <span className="text-xs text-status-maintain">Offline since {formatDistanceToNow(new Date(info.lastSeen))} ago</span>;
	return <span className="text-xs text-muted-foreground">Waiting for the bridge to start</span>;
}

function TokenSetup({ token }: { token: string }) {
	return (
		<div className="space-y-2 text-sm">
			<p className="text-muted-foreground">
				Copy this token now: it isn&rsquo;t shown again. Put it in the <span className="font-mono text-xs">.env</span> next
				to your GymMane compose file:
			</p>
			<CopyField value={`SETSMITH_BRIDGE_TOKEN=${token}`} label="Bridge token" />
			<p className="text-muted-foreground">
				Then add this service to that compose file, pointing the volume at the folder GymMane&rsquo;s phone app syncs
				with, and run <span className="font-mono text-xs">docker compose up -d setsmith-bridge</span>:
			</p>
			<CopyField value={bridgeCompose()} label="Compose service" multiline />
		</div>
	);
}

function CopyField({ value, label, multiline }: { value: string; label: string; multiline?: boolean }) {
	const [copied, setCopied] = useState(false);
	const copy = async () => {
		await navigator.clipboard.writeText(value);
		setCopied(true);
		setTimeout(() => setCopied(false), 1500);
	};
	return (
		<div className="flex items-start gap-2">
			{multiline ? (
				<pre className="flex-1 overflow-x-auto rounded-md bg-muted p-2 text-xs" aria-label={label}>
					{value}
				</pre>
			) : (
				<Input readOnly value={value} onFocus={(e) => e.target.select()} className="text-xs" aria-label={label} />
			)}
			<Button size="sm" variant="outline" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`} className="w-9 shrink-0 px-0">
				{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
			</Button>
		</div>
	);
}
