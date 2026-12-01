import { useSyncExternalStore } from 'react';

import type { CodeEditorQuickDiffKind } from './code-editor-quick-diff';
import type { CodeEditorTextDocument } from './CodeEditorTextDocument';
import type { editor } from './monaco-entry';
import type { QuickDiffVersions } from './quick-diff-changes';

type VersionDocument = CodeEditorTextDocument<editor.ITextModel> | null;

/** The documents of a file's versions, which need not have their text yet. */
export type CodeEditorTextVersions = Readonly<Record<CodeEditorQuickDiffKind, VersionDocument>>;

function subscribeToNothing(): () => void {
	return () => undefined;
}

function noState(): null {
	return null;
}

function useDocumentModel(document: VersionDocument): editor.ITextModel | null {
	const state = useSyncExternalStore(
		document?.subscribe ?? subscribeToNothing,
		document?.getState ?? noState,
	);
	return state?.kind === 'text' ? state.model : null;
}

/** The models of a file's versions, while they have them; null for none. */
export function useVersionModels(versions: CodeEditorTextVersions | null): QuickDiffVersions {
	return {
		primary: useDocumentModel(versions?.primary ?? null),
		secondary: useDocumentModel(versions?.secondary ?? null),
	};
}
