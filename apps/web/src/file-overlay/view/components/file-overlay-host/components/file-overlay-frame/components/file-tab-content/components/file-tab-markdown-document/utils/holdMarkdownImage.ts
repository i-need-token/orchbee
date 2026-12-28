import {
	blobDataUrl,
	type CodeEditorOverlayDocuments,
	type CodeEditorOverlayHold,
} from '../../../../../../../../../../../code-editor';
import type {
	MarkdownPreviewImage,
	MarkdownPreviewImageState,
} from '../../../../../../../../../../../markdown-preview';
import type { FileOverlayMarkdownImage } from '../../../../../../../../../file-overlay-contract';

const LOADING: MarkdownPreviewImageState = { kind: 'loading' };
const MISSING: MarkdownPreviewImageState = { kind: 'missing' };

/**
 * Holds an image of a Markdown document, whose file `locate` finds, as its own tab would hold it, so
 * that the preview shows the image again when its file changes, as VS Code's does. Also as there, an
 * image in the document's own folder shows wherever the document lies, and any other one only inside
 * the folder of the session that `documents` read from.
 */
export function holdMarkdownImage(
	documents: CodeEditorOverlayDocuments,
	locate: (signal: AbortSignal) => Promise<FileOverlayMarkdownImage | null>,
): MarkdownPreviewImage {
	const controller = new AbortController();
	const { signal } = controller;
	const listeners = new Set<() => void>();
	let hold: CodeEditorOverlayHold | null = null;
	let unfollow: (() => void) | null = null;
	let state: MarkdownPreviewImageState = LOADING;
	const update = (next: MarkdownPreviewImageState): void => {
		if (signal.aborted) return;
		state = next;
		for (const listener of listeners) listener();
	};
	const show = async (): Promise<void> => {
		const image = await locate(signal);
		if (signal.aborted) return;
		if (image === null) {
			update(MISSING);
			return;
		}
		const source = image.beside ? 'restored' : 'tree';
		hold = documents.open(image.resource, { source, text: false });
		if (hold.kind !== 'image') {
			// The preview has no use for what a name that is no image's opens as.
			hold.release();
			update(MISSING);
			return;
		}
		const { document } = hold;
		const read = (): void => {
			const held = document.getState();
			if (held.kind !== 'image') {
				update(held.kind === 'loading' ? LOADING : MISSING);
				return;
			}
			const settle = (next: MarkdownPreviewImageState): void => {
				if (document.getState() === held) update(next);
			};
			blobDataUrl(held.picture).then(
				(address) => settle({ kind: 'image', source: address }),
				() => settle(MISSING),
			);
		};
		unfollow = document.subscribe(read);
		read();
	};
	// Documents disposed of meanwhile hold nothing.
	show().catch(() => update(MISSING));
	return {
		getState: () => state,
		release: () => {
			controller.abort();
			unfollow?.();
			hold?.release();
			listeners.clear();
		},
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
}
