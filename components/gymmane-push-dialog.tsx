"use client";

import { withPushedVersion } from "@/lib/routine-versions";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/lib/auth-context";
import { useExercises } from "@/lib/exercise-context";
import { saveRoutineToFirebase, saveSettingToFirebase } from "@/lib/firebase-storage";
import {
	BRIDGE_SETTING,
	bridgeOnline,
	newPushRequest,
	PUSH_SETTING,
	type BridgeInfo,
	type PushRequest,
} from "@/lib/gymmane/bridge";
import { buildGymManeExport, gymmaneZip, type GymManeExport } from "@/lib/gymmane/build";
import { useLiveSetting } from "@/lib/gymmane/use-live-setting";
import { useSettings } from "@/lib/settings-context";
import type { Routine } from "@/lib/types";
import { formatDistanceToNow } from "date-fns";
import { CheckCircle2, Download, Loader2, Send, Share } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

interface GymManePushDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	routine: Routine;
	setRoutine: (update: (routine: Routine) => Routine) => void;
}

const fileOf = (exp: GymManeExport) =>
	new File([gymmaneZip(exp) as BlobPart], exp.fileName, { type: "application/zip" });

function download(file: File) {
	const url = URL.createObjectURL(file);
	const a = document.createElement("a");
	a.href = url;
	a.download = file.name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const canShareFile = (file: File) =>
	typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });

type Sent = { kind: "bridge"; id: string } | { kind: "file"; fileName: string };

export function GymManePushDialog({ open, onOpenChange, routine, setRoutine }: GymManePushDialogProps) {
	const { user } = useAuth();
	const { getExercise } = useExercises();
	const { defaults } = useSettings();
	const bridge = useLiveSetting<BridgeInfo>(BRIDGE_SETTING, open);
	const push = useLiveSetting<PushRequest>(PUSH_SETTING, open);
	const [sent, setSent] = useState<Sent | null>(null);
	const [sending, setSending] = useState(false);

	// Rebuilt each time the dialog opens, so the file's timestamp is current.
	const exp = useMemo(
		() => (open ? buildGymManeExport(routine, getExercise, defaults) : null),
		[open, routine, getExercise, defaults]
	);
	const file = useMemo(() => (exp ? fileOf(exp) : null), [exp]);
	const useBridge = Boolean(user && bridge);

	const remember = (done: GymManeExport) => {
		const updated = withPushedVersion({ ...routine, gymmane: done.link }, "gymmane");
		setRoutine((r) => ({ ...r, gymmane: done.link, versions: updated.versions }));
		// Signed-in users get the link saved, so every device archives the same days.
		if (user) {
			saveRoutineToFirebase(user.uid, updated).catch((error) => console.error("Failed to save GymMane link:", error));
		}
	};

	const handlePush = async () => {
		if (!exp || !user) return;
		setSending(true);
		try {
			const request = newPushRequest(routine.name, exp);
			await saveSettingToFirebase(user.uid, PUSH_SETTING, request);
			remember(exp);
			setSent({ kind: "bridge", id: request.id });
		} catch (e) {
			toast.error("Couldn't push", { description: e instanceof Error ? e.message : String(e) });
		} finally {
			setSending(false);
		}
	};

	const handleDownload = () => {
		if (!exp || !file) return;
		download(file);
		remember(exp);
		setSent({ kind: "file", fileName: exp.fileName });
	};

	const handleShare = async () => {
		if (!exp || !file) return;
		try {
			await navigator.share({ files: [file], title: file.name });
			remember(exp);
			setSent({ kind: "file", fileName: exp.fileName });
		} catch (e) {
			// Closing the share sheet is not an error worth showing.
			if (!(e instanceof DOMException && e.name === "AbortError")) handleDownload();
		}
	};

	const close = (o: boolean) => {
		if (!o) setSent(null);
		onOpenChange(o);
	};

	const summary = exp?.summary;
	const canSend = Boolean(summary && summary.days.length + summary.archived.length > 0);
	const delivered = sent?.kind === "bridge" && push?.id === sent.id ? push.delivered : undefined;

	return (
		<Dialog open={open} onOpenChange={close}>
			<DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>Push to GymMane</DialogTitle>
					<DialogDescription>
						&ldquo;{routine.name}&rdquo; becomes a GymMane routine group with one routine per day.
					</DialogDescription>
				</DialogHeader>

				{summary && !sent && (
					<div className="space-y-3 text-sm">
						{summary.days.length === 0 ? (
							<p>Add some exercises first: days without exercises aren&rsquo;t sent.</p>
						) : (
							<p>
								{routine.gymmane ? "Updates" : "Adds"} {summary.days.length} routine
								{summary.days.length > 1 ? "s" : ""}: {summary.days.join(", ")}.
							</p>
						)}
						{summary.archived.length > 0 && <p>Archives days you removed: {summary.archived.join(", ")}.</p>}
						{summary.skipped.length > 0 && (
							<p className="text-muted-foreground">Skipped (no exercises): {summary.skipped.join(", ")}</p>
						)}
						{summary.custom.length > 0 && (
							<p className="text-muted-foreground">
								GymMane&rsquo;s library has no match for {summary.custom.join(", ")}, so{" "}
								{summary.custom.length > 1 ? "they are added as custom exercises" : "it is added as a custom exercise"}.
							</p>
						)}
						{useBridge ? (
							<BridgeNote bridge={bridge!} />
						) : (
							<>
								<FileSteps fileName={exp!.fileName} />
								<p className="text-muted-foreground">
									Tired of moving files? Set up automatic delivery in Settings &rsaquo; Push routines to.
								</p>
							</>
						)}
					</div>
				)}

				{sent?.kind === "bridge" && (
					<div className="space-y-2 text-sm">
						{delivered ? (
							<>
								<p className="flex items-center gap-2 font-medium">
									<CheckCircle2 className="h-4 w-4 text-status-optimal" />
									Delivered to GymMane&rsquo;s folder.
								</p>
								<p className="text-muted-foreground">
									Open GymMane, or tap Auto backup &rsaquo; Sync now, to see it. A GymMane server picks it up within
									15 seconds.
								</p>
							</>
						) : (
							<>
								<p className="flex items-center gap-2 font-medium">
									<Loader2 className="h-4 w-4 animate-spin" />
									Sent. Waiting for your bridge to deliver it&hellip;
								</p>
								{!bridgeOnline(bridge ?? null) && (
									<p className="text-muted-foreground">
										Your bridge hasn&rsquo;t checked in lately; it delivers the push as soon as it&rsquo;s back.
										You can close this.
									</p>
								)}
							</>
						)}
					</div>
				)}

				{sent?.kind === "file" && (
					<div className="space-y-3 text-sm">
						<p className="flex items-center gap-2 font-medium">
							<CheckCircle2 className="h-4 w-4 text-status-optimal" />
							File ready. Now put it in GymMane&rsquo;s sync folder.
						</p>
						<FileSteps fileName={sent.fileName} />
					</div>
				)}

				<DialogFooter className="gap-2">
					{!sent && canSend && useBridge && (
						<>
							<Button variant="ghost" onClick={handleDownload}>
								<Download className="h-4 w-4" />
								Download instead
							</Button>
							<Button onClick={handlePush} disabled={sending}>
								{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
								Push
							</Button>
						</>
					)}
					{!sent && canSend && !useBridge && (
						<>
							{file && canShareFile(file) && (
								<Button variant="outline" onClick={handleShare}>
									<Share className="h-4 w-4" />
									Share file
								</Button>
							)}
							<Button onClick={handleDownload}>
								<Download className="h-4 w-4" />
								Download file
							</Button>
						</>
					)}
					{sent && (
						<Button variant="outline" onClick={() => close(false)}>
							Close
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function BridgeNote({ bridge }: { bridge: BridgeInfo }) {
	if (bridgeOnline(bridge)) {
		return <p className="text-muted-foreground">Your bridge drops it into GymMane&rsquo;s folder within seconds.</p>;
	}
	return (
		<p className="text-status-maintain">
			{bridge.lastSeen
				? `Your bridge last checked in ${formatDistanceToNow(new Date(bridge.lastSeen))} ago.`
				: "Your bridge hasn't checked in yet."}{" "}
			The push waits in your account until it does.
		</p>
	);
}

function FileSteps({ fileName }: { fileName: string }) {
	return (
		<ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
			<li>
				Save <span className="font-mono text-xs break-all">{fileName}</span> into the folder GymMane&rsquo;s Auto
				backup uses, without renaming it. On a phone, sharing it to Syncthing or your file manager can save it
				straight there.
			</li>
			<li>Open GymMane, or tap Auto backup &rsaquo; Sync now. A GymMane server picks it up within 15 seconds.</li>
			<li>Only the newest Setsmith file is read, so older ones can be deleted.</li>
		</ol>
	);
}
