import type {
	CodeEditorOverlayDocuments,
	CodeEditorOverlayHold,
} from '../../../../../../../../../../../code-editor';
import type { FileResource } from '../../../../../../../../../../../file-session';
import type {
	MarkdownPreviewImage,
	MarkdownPreviewImageState,
} from '../../../../../../../../../../../markdown-preview';

const LOADING: MarkdownPreviewImageState = { kind: 'loading' };
const MISSING: MarkdownPreviewImageState = { kind: 'missing' };

/**
 * Holds an image of a Markdown document, whose file `locate` finds, as its own tab would hold it, so
 * that the preview shows the image again when its file changes, as VS Code's does.
 */
export function holdMarkdownImage(
	documents: CodeEditorOverlayDocuments,
	locate: (signal: AbortSignal) => Promise<FileResource | null>,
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
		const resource = await locate(signal);
		if (signal.aborted) return;
		if (resource === null) {
			update(MISSING);
			return;
		}
		hold = documents.open(resource, { source: 'tree', text: false });
		if (hold.kind === 'text') {
			// A name that is no image's opens as text, which the preview has no use for.
			hold.release();
			update(MISSING);
			return;
		}
		const { document } = hold;
		const read = (): void => {
			const held = document.getState();
			if (held.kind === 'image') update({ kind: 'image', source: held.source });
			else update(held.kind === 'loading' ? LOADING : MISSING);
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
