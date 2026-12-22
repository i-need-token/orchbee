import { useLayoutEffect, useState } from 'react';

import type { CodeEditorOverlayDocuments } from '../../../../../../../../../../../code-editor';
import type { FileTabChange, FileTabSide } from '../../../../../../../../../../file-tab-inputs';
import type { FileOverlayReplacePreviews } from '../../../../../../../../../file-overlay-contract';

type ChangeHold = ReturnType<CodeEditorOverlayDocuments['openVersion']>;
type ChangeDocument = ChangeHold['document'];

/** A change's tab with the documents of its sides: the left side's, null without one, and the right's. */
interface FileTabHeldChange {
	readonly change: FileTabChange;
	readonly modified: ChangeDocument;
	readonly original: ChangeDocument | null;
	readonly tabId: string;
}

const NO_CHANGES = (): (() => void) => () => undefined;

/**
 * Holds a side's document: a version from Git, which `scope` reads, or from Local History, an empty
 * one, the file's content on disk apart from its shared text, the file's text with the Search view's
 * replacements or with a side of its merge conflicts, a new file's text, or the working tree's file as
 * text whatever its name.
 */
function holdSide(
	documents: CodeEditorOverlayDocuments,
	scope: CodeEditorOverlayDocuments,
	side: FileTabSide,
	previews: FileOverlayReplacePreviews | null,
): ChangeHold {
	if (side.kind === 'git') return scope.openVersion(side);
	if (side.kind === 'history') return documents.openHistory(side.resource, side.entry);
	if (side.kind === 'empty') return documents.openEmpty(side.resource.path);
	if (side.kind === 'disk') return documents.openDisk(side.resource);
	if (side.kind === 'conflicts') return documents.openConflictSide(side.resource, side.side);
	if (side.kind === 'replace') {
		const { key } = side.resource;
		return documents.openDerived(side.resource, {
			derive: (text) => previews?.replaced(key, text) ?? null,
			subscribe: previews === null ? NO_CHANGES : (listener) => previews.subscribe(listener),
		});
	}
	const hold =
		side.kind === 'untitled'
			? documents.openUntitled(side.name)
			: documents.open(side.resource, { source: 'restored', text: true });
	if (hold.kind === 'text') return hold;
	hold.release();
	throw new Error('A file opened as text opened in the image preview.');
}

/**
 * Holds the documents of a change's sides while its tab shows, as VS Code resolves a diff editor's
 * models as it opens, and null until they are first held. The holds are taken before the next paint
 * and let go of only after the next change's are taken, so a side two changes share keeps its document
 * rather than reading it again. Until a change's are held the last one's stay, with the tab they are
 * of, so nothing acts on a tab through another's documents.
 */
export function useFileTabChangeDocuments(
	documents: CodeEditorOverlayDocuments,
	scope: CodeEditorOverlayDocuments,
	change: FileTabChange,
	tabId: string,
	previews: FileOverlayReplacePreviews | null,
): FileTabHeldChange | null {
	const [held, setHeld] = useState<FileTabHeldChange | null>(null);
	useLayoutEffect(() => {
		const right = holdSide(documents, scope, change.right, previews);
		const left = change.left === null ? null : holdSide(documents, scope, change.left, previews);
		setHeld({ change, modified: right.document, original: left?.document ?? null, tabId });
		return () => {
			queueMicrotask(() => {
				right.release();
				left?.release();
			});
		};
	}, [change, documents, previews, scope, tabId]);
	return held;
}
