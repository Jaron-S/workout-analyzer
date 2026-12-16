"use client";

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
import { saveRoutineToFirebase } from "@/lib/firebase-storage";
import { buildGymManeExport, gymmaneZip, type GymManeExport } from "@/lib/gymmane/build";
import { useSettings } from "@/lib/settings-context";
import type { Routine } from "@/lib/types";
import { CheckCircle2, Download, Share } from "lucide-react";
import { useMemo, useState } from "react";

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

export function GymManePushDialog({ open, onOpenChange, routine, setRoutine }: GymManePushDialogProps) {
	const { user } = useAuth();
	const { getExercise } = useExercises();
	const { defaults } = useSettings();
	const [saved, setSaved] = useState<GymManeExport | null>(null);

	// Rebuilt each time the dialog opens, so the file's timestamp is current.
	const exp = useMemo(
		() => (open ? buildGymManeExport(routine, getExercise, defaults) : null),
		[open, routine, getExercise, defaults]
	);
	const file = useMemo(() => (exp ? fileOf(exp) : null), [exp]);

	const remember = (done: GymManeExport) => {
		setSaved(done);
		const updated = { ...routine, gymmane: done.link };
		setRoutine((r) => ({ ...r, gymmane: done.link }));
		// Signed-in users get the link saved, so every device archives the same days.
		if (user) {
			saveRoutineToFirebase(user.uid, updated).catch((error) => console.error("Failed to save GymMane link:", error));
		}
	};

	const handleDownload = () => {
		if (!exp || !file) return;
		download(file);
		remember(exp);
	};

	const handleShare = async () => {
		if (!exp || !file) return;
		try {
			await navigator.share({ files: [file], title: file.name });
			remember(exp);
		} catch (e) {
			// Closing the share sheet is not an error worth showing.
			if (!(e instanceof DOMException && e.name === "AbortError")) download(file);
		}
	};

	const close = (o: boolean) => {
		if (!o) setSaved(null);
		onOpenChange(o);
	};

	const summary = exp?.summary;

	return (
		<Dialog open={open} onOpenChange={close}>
			<DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>Push to GymMane</DialogTitle>
					<DialogDescription>
						&ldquo;{routine.name}&rdquo; becomes a GymMane routine group with one routine per day.
					</DialogDescription>
				</DialogHeader>

				{summary && !saved && (
					<div className="space-y-3 text-sm">
						{summary.days.length === 0 ? (
							<p>Add some exercises first: days without exercises aren&rsquo;t sent.</p>
						) : (
							<p>
								{routine.gymmane ? "Updates" : "Adds"} {summary.days.length} routine
								{summary.days.length > 1 ? "s" : ""}: {summary.days.join(", ")}.
							</p>
						)}
						{summary.archived.length > 0 && (
							<p>Archives days you removed: {summary.archived.join(", ")}.</p>
						)}
						{summary.skipped.length > 0 && (
							<p className="text-muted-foreground">Skipped (no exercises): {summary.skipped.join(", ")}</p>
						)}
						{summary.custom.length > 0 && (
							<p className="text-muted-foreground">
								GymMane&rsquo;s library has no match for {summary.custom.join(", ")}, so{" "}
								{summary.custom.length > 1 ? "they are added as custom exercises" : "it is added as a custom exercise"}.
							</p>
						)}
						<Steps fileName={exp!.fileName} />
					</div>
				)}

				{saved && (
					<div className="space-y-3 text-sm">
						<p className="flex items-center gap-2 font-medium">
							<CheckCircle2 className="h-4 w-4 text-status-optimal" />
							File ready. Now put it in GymMane&rsquo;s sync folder.
						</p>
						<Steps fileName={saved.fileName} />
					</div>
				)}

				<DialogFooter className="gap-2">
					{!saved && summary && summary.days.length + summary.archived.length > 0 && (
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
					{saved && (
						<Button variant="outline" onClick={() => close(false)}>
							Close
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function Steps({ fileName }: { fileName: string }) {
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
