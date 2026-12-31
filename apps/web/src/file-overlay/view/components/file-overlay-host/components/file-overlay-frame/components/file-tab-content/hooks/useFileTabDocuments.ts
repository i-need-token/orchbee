import { useMemoizedFn } from '@orchbee/foundation/react';
import { resolveOrchbeeLocale, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useState, useSyncExternalStore } from 'react';

import {
	loadCodeEditor,
	type CodeEditorOverlayDocuments,
} from '../../../../../../../../../code-editor';
import type { FileTabContents, FileTabShown } from '../../../../../../../../workspace-stores';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;

/** The code editor's chunk as the content area waits for it. */
type CodeEditorLoad =
	| { readonly kind: 'failed' }
	| { readonly kind: 'loading' }
	| { readonly kind: 'ready'; readonly runtime: CodeEditorRuntime };

interface FileTabDocuments {
	/** The documents of the tab's files, which a change's content holds its own from; null until attached. */
	readonly documents: CodeEditorOverlayDocuments | null;
	readonly load: CodeEditorLoad;
	/** Loads the code editor again after its chunk failed to load. */
	readonly retry: () => void;
	/** The documents of what the tab's terminal alone serves, as versions in Git; null until attached. */
	readonly scope: CodeEditorOverlayDocuments | null;
	/**
	 * The file and document of the active tab, or of the tab a Panel shows; null without one or until
	 * the documents are attached.
	 */
	readonly shown: FileTabShown | null;
}

const LOADING: CodeEditorLoad = { kind: 'loading' };
const FAILED: CodeEditorLoad = { kind: 'failed' };
const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * Loads the code editor for the content area, gives the tabs their documents once it has loaded,
 * and follows what the active tab shows, or with `tabId` what the tab a Panel shows does. Without a
 * file session to read from, nothing loads.
 */
export function useFileTabDocuments(
	contents: FileTabContents | null,
	tabId?: string,
): FileTabDocuments {
	const locale = resolveOrchbeeLocale([useOrchbeeIntl().locale]);
	const [load, setLoad] = useState<CodeEditorLoad>(LOADING);
	const [attempt, setAttempt] = useState(0);
	const reading = contents !== null;
	useEffect(() => {
		if (!reading) return undefined;
		let current = true;
		void loadCodeEditor(locale).then(
			(runtime) => {
				if (current) setLoad({ kind: 'ready', runtime });
			},
			() => {
				if (current) setLoad(FAILED);
			},
		);
		return () => {
			current = false;
		};
	}, [attempt, locale, reading]);
	const runtime = load.kind === 'ready' ? load.runtime : null;
	// The documents stay attached for as long as the Workspace's tabs live, not only while they show.
	useEffect(() => {
		if (runtime === null || contents === null) return;
		contents.attach((lease) => runtime.createCodeEditorFileDocuments(runtime, lease));
	}, [contents, runtime]);
	// Read as the content renders, so of the tab it renders with: a memoized function would still read
	// the tab before, and the editor or the preview that moves to the next one would go in between.
	const shownOf = (): FileTabShown | null => {
		if (contents === null) return null;
		return tabId === undefined ? contents.getShown() : contents.getViewShown(tabId);
	};
	const documentsOf = (): CodeEditorOverlayDocuments | null => {
		if (contents === null) return null;
		return tabId === undefined ? contents.getDocuments() : contents.getViewDocuments(tabId);
	};
	const scopeOf = (): CodeEditorOverlayDocuments | null => {
		if (contents === null) return null;
		return tabId === undefined ? contents.getScope() : contents.getViewScope(tabId);
	};
	const subscribe = contents?.subscribe ?? subscribeToNothing;
	const shown = useSyncExternalStore(subscribe, shownOf, shownOf);
	const documents = useSyncExternalStore(subscribe, documentsOf, documentsOf);
	const scope = useSyncExternalStore(subscribe, scopeOf, scopeOf);
	const retry = useMemoizedFn(() => {
		setLoad(LOADING);
		setAttempt((count) => count + 1);
	});
	return { documents, load, retry, scope, shown };
}
