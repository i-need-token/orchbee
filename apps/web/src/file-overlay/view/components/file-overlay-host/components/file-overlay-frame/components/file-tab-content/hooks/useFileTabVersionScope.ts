import { useSyncExternalStore } from 'react';

import type { CodeEditorOverlayDocuments } from '../../../../../../../../../code-editor';
import type { FileOverlayFileGit } from '../../../../../../../file-overlay-contract';
import { useFileOverlayHostContents } from '../../../../../contexts/file-overlay-host-store';

const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * The documents that hold a tab's versions in Git: those of the session its `git` goes through, which
 * reads them again as its repository moves on, and `scope` before one was found.
 */
export function useFileTabVersionScope<Scope extends CodeEditorOverlayDocuments | null>(
	git: FileOverlayFileGit | null,
	scope: Scope,
): CodeEditorOverlayDocuments | Scope {
	const contents = useFileOverlayHostContents();
	const terminal = useSyncExternalStore(
		git?.subscribe ?? subscribeToNothing,
		() => git?.reader().terminal,
	);
	return terminal === undefined ? scope : (contents?.scopeOn(terminal) ?? scope);
}
