import { useSyncExternalStore } from 'react';

import type { CodeEditorTextDocument } from '../../CodeEditorTextDocument';
import type { editor } from '../../monaco-entry';

function subscribeToNothing(): () => void {
	return () => undefined;
}

function noState(): null {
	return null;
}

/** A document's model while it has one; null without a document. */
export function useDocumentModel(
	document: CodeEditorTextDocument<editor.ITextModel> | null,
): editor.ITextModel | null {
	const state = useSyncExternalStore(
		document?.subscribe ?? subscribeToNothing,
		document?.getState ?? noState,
	);
	return state?.kind === 'text' ? state.model : null;
}
