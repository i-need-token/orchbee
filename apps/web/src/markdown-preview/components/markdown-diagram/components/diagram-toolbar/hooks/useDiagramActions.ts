import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useContext, useEffect, useState } from 'react';

import type { DesktopFileDownloads } from '../../../../../../file-session';
import { mermaidPng, type MermaidImage } from '../../../../../../mermaid-diagram';
import { MarkdownDownloadsContext } from '../../../../../markdown-downloads';

/** How the last of a diagram's actions went: its code copied, its picture copied, or a failure. */
type DiagramOutcome = 'code-copied' | 'copied' | 'copy-failed' | 'save-failed';

interface DiagramActions {
	readonly copyCode: () => void;
	readonly copyImage: () => void;
	readonly saveImage: () => void;
	/** How the last action went, for a moment after it did; null otherwise. */
	readonly outcome: DiagramOutcome | null;
}

/** How long a diagram says how an action went, as a conversation's copy buttons do. */
const SAID_MILLISECONDS = 1500;
/** How long a downloaded picture's address stays, for the browser to read it. */
const DOWNLOAD_ADDRESS_MILLISECONDS = 60_000;

/** Downloads `png` as a browser downloads a file, to where it puts downloads. */
function download(png: Blob, name: string): void {
	const address = URL.createObjectURL(png);
	const link = document.createElement('a');
	link.href = address;
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(address), DOWNLOAD_ADDRESS_MILLISECONDS);
}

/**
 * Saves `png` where the person chooses in the system's save dialog; false when it could not be
 * written, and true once it was or when the person cancelled.
 */
async function saveThroughDialog(
	downloads: DesktopFileDownloads,
	png: Promise<Blob>,
	dialog: Parameters<DesktopFileDownloads['choose']>[0],
): Promise<boolean> {
	const chosen = await downloads.choose(dialog);
	if (chosen === null) return true;
	try {
		const bytes = new Uint8Array(await (await png).arrayBuffer());
		const opened = await chosen.file([]);
		if (opened.kind === 'error') {
			chosen.cancel();
			return false;
		}
		const file = opened.value;
		if ((await file.write(bytes)) !== null) {
			file.drop();
			chosen.cancel();
			return false;
		}
		const failure = (await file.close()) ?? (await chosen.finish());
		if (failure !== null) chosen.cancel();
		return failure === null;
	} catch {
		chosen.cancel();
		return false;
	}
}

/**
 * What a drawn diagram's buttons do: copy its code, copy its picture, and save its picture, through
 * Desktop's save dialog or as a browser download, each saying for a moment how it went.
 */
export function useDiagramActions(source: string, image: MermaidImage): DiagramActions {
	const intl = useOrchbeeIntl();
	const downloads = useContext(MarkdownDownloadsContext);
	const [outcome, setOutcome] = useState<DiagramOutcome | null>(null);
	useEffect(() => {
		if (outcome === null) return undefined;
		const timer = setTimeout(() => setOutcome(null), SAID_MILLISECONDS);
		return () => clearTimeout(timer);
	}, [outcome]);
	const copyCode = useMemoizedFn(() => {
		void navigator.clipboard.writeText(source).then(
			() => setOutcome('code-copied'),
			() => setOutcome('copy-failed'),
		);
	});
	const copyImage = useMemoizedFn(() => {
		// The clipboard takes the picture while it is made, within the press that asked for it.
		void navigator.clipboard.write([new ClipboardItem({ 'image/png': mermaidPng(image) })]).then(
			() => setOutcome('copied'),
			() => setOutcome('copy-failed'),
		);
	});
	const saveImage = useMemoizedFn(() => {
		const name = `${intl.formatMessage(markdownPreviewMessages.diagramFileName)}.png`;
		const png = mermaidPng(image);
		const saved =
			downloads === null
				? png.then((made) => {
						download(made, name);
						return true;
					})
				: saveThroughDialog(downloads, png, {
						button: intl.formatMessage(markdownPreviewMessages.diagramSave),
						name,
						title: intl.formatMessage(markdownPreviewMessages.diagramSaveImage),
					});
		// The picture is made while the dialog shows; one the person cancelled fails unheard.
		png.catch(() => undefined);
		void saved.then(
			(done) => {
				if (!done) setOutcome('save-failed');
			},
			() => setOutcome('save-failed'),
		);
	});
	return { copyCode, copyImage, outcome, saveImage };
}
