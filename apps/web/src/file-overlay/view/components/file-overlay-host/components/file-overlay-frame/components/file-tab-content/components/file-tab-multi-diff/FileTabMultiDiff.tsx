import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import type {
	CodeEditorMultiDiffHandle,
	CodeEditorOverlayDocuments,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import { codeEditorKeyChords } from '../../../../../../../../../../code-editor-keys';
import { useWorkbenchKeyboardScope } from '../../../../../../../../../../workbench-keyboard-scopes';
import type { FileTabChangeList } from '../../../../../../../../../file-tab-inputs';
import { fileTabId } from '../../../../../../../../../model';
import {
	useFileOverlayHostChanges,
	useFileOverlayHostContents,
	useFileOverlayHostOfferContentFocus,
	useFileOverlayHostPlatform,
} from '../../../../../../contexts/file-overlay-host-store';
import { useMultiDiffActions } from './hooks/useMultiDiffActions';
import { useMultiDiffEntries } from './hooks/useMultiDiffEntries';
import { useStashActions } from './hooks/useStashActions';
import styles from './FileTabMultiDiff.module.css';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;

const subscribeToNothing = (): (() => void) => () => undefined;

interface FileTabMultiDiffProps {
	readonly documents: CodeEditorOverlayDocuments;
	readonly multiDiff: FileTabChangeList;
	readonly runtime: CodeEditorRuntime;
	readonly tabId: string;
}

/**
 * A multi-diff tab, as VS Code's multi-diff editor follows a Source Control group or shows a commit or
 * a stash: every change of it in one list, which follows the group as it changes, keeps its view under
 * the tab, and scrolls to the change an open names, once for that open. Its title adds VS Code's
 * Collapse All Diffs or Expand All Diffs and a stash's actions, and each file's header VS Code's
 * actions of the group and Open File. An empty list says so, and one not read yet that it loads.
 */
export function FileTabMultiDiff({
	documents,
	multiDiff,
	runtime,
	tabId,
}: FileTabMultiDiffProps): ReactNode {
	const intl = useOrchbeeIntl();
	const changes = useFileOverlayHostChanges();
	const contents = useFileOverlayHostContents();
	const platform = useFileOverlayHostPlatform();
	const rootReference = useRef<HTMLDivElement>(null);
	// Another open of the same list may only name another change to reveal.
	const [list, setList] = useState(multiDiff);
	if (list !== multiDiff && fileTabId(list) !== fileTabId(multiDiff)) setList(multiDiff);
	const entries = useMultiDiffEntries(documents, changes, list);
	// The view moves from list to list, and a handle is its tab's alone.
	const [held, setHeld] = useState<{
		readonly handle: CodeEditorMultiDiffHandle;
		readonly tabId: string;
	} | null>(null);
	const onHandle = useMemoizedFn((next: CodeEditorMultiDiffHandle | null) => {
		setHeld(next === null ? null : { handle: next, tabId });
	});
	const handle = held?.tabId === tabId ? held.handle : null;
	const actions = useMultiDiffActions(handle, list);
	useStashActions(list.kind === 'stash-diff' ? list : null, tabId);
	const focusable = useSyncExternalStore(
		handle?.subscribe ?? subscribeToNothing,
		() => handle?.focusable() === true,
	);
	const takeKeys = useMemoizedFn(() => handle?.focus());
	useFileOverlayHostOfferContentFocus(tabId, focusable ? takeKeys : null);
	useWorkbenchKeyboardScope(rootReference, {
		kind: 'code-editor',
		yields: codeEditorKeyChords(platform, navigator.userAgent),
	});
	useEffect(() => {
		const { reveal } = multiDiff;
		if (reveal === null || handle === null || entries === null || contents === null) return;
		// The first list read decides, as VS Code reveals the change as its editor opens.
		if (contents.takeReveal(multiDiff) && entries.some((entry) => entry.key === reveal)) {
			handle.reveal(reveal);
		}
	}, [contents, entries, handle, multiDiff]);
	return (
		<div className={styles['root']} ref={rootReference}>
			{entries === null ? null : (
				<runtime.CodeEditorMultiDiffView
					actions={actions}
					entries={entries}
					onHandle={onHandle}
					runtime={runtime}
					viewStateKey={tabId}
					viewStates={documents.multiDiffViewStates}
				/>
			)}
			{entries === null || entries.length === 0 ? (
				<p className={styles['empty']}>
					{intl.formatMessage(
						entries === null
							? fileOverlayMessages.multiDiffLoading
							: fileOverlayMessages.noChangedFiles,
					)}
				</p>
			) : null}
		</div>
	);
}
