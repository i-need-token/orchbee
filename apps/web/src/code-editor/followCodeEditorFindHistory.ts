import type { CodeEditorFindHistory } from './code-editor-find-history';
import { CodeEditorStorageService } from './CodeEditorStorageService';
import type { editor } from './monaco-entry';

/**
 * Makes what the find widgets of Monaco's editors offer again `history`'s. Monaco keeps it in its
 * storage service and takes a page's own service only with the first editor, and only before
 * anything else needs its services, so this makes one that never shows and runs before every other
 * call that needs them. Languages register without them.
 */
export function followCodeEditorFindHistory(
	history: CodeEditorFindHistory,
	monaco: { readonly editor: Pick<typeof editor, 'create'> },
): void {
	const first = monaco.editor.create(
		document.createElement('div'),
		{ model: null },
		{ storageService: new CodeEditorStorageService(history) },
	);
	first.dispose();
}
