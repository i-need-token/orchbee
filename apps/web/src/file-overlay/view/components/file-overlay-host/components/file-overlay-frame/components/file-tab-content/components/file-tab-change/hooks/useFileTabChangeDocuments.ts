import { useLayoutEffect, useState } from 'react';

import type { CodeEditorOverlayDocuments } from '../../../../../../../../../../../code-editor';
import type { FileChangeSide, FileTabChange } from '../../../../../../../../../../file-tab-inputs';

type ChangeHold = ReturnType<CodeEditorOverlayDocuments['openVersion']>;
type ChangeDocument = ChangeHold['document'];

/** The documents of a change's sides: the left side's, null without one, and the right side's. */
interface FileTabChangeDocuments {
	readonly modified: ChangeDocument;
	readonly original: ChangeDocument | null;
}

/**
 * Holds a side's document: a version from Git, the file's content on disk apart from its shared
 * text, or the working tree's file as text whatever its name.
 */
function holdSide(documents: CodeEditorOverlayDocuments, side: FileChangeSide): ChangeHold {
	if (side.kind === 'git') return documents.openVersion(side);
	if (side.kind === 'disk') return documents.openDisk(side.resource);
	const hold = documents.open(side.resource, { source: 'diff', text: true });
	if (hold.kind === 'text') return hold;
	hold.release();
	throw new Error('A file opened as text opened in the image preview.');
}

/**
 * Holds the documents of a change's sides while its tab shows, as VS Code resolves a diff editor's
 * models as it opens, and null until they are first held. The holds are taken before the next paint
 * and let go of only after the next change's are taken, so another open of the same change, or a
 * side two changes share, keeps its document rather than reading it again.
 */
export function useFileTabChangeDocuments(
	documents: CodeEditorOverlayDocuments,
	change: FileTabChange,
): FileTabChangeDocuments | null {
	const [held, setHeld] = useState<FileTabChangeDocuments | null>(null);
	useLayoutEffect(() => {
		const right = holdSide(documents, change.right);
		const left = change.left === null ? null : holdSide(documents, change.left);
		setHeld({ modified: right.document, original: left?.document ?? null });
		return () => {
			queueMicrotask(() => {
				right.release();
				left?.release();
			});
		};
	}, [change, documents]);
	return held;
}
