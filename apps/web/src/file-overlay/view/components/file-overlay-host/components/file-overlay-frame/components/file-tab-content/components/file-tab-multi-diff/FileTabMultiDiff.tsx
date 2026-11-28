import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import type {
	CodeEditorMultiDiffHandle,
	CodeEditorOverlayDocuments,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import { codeEditorKeyChords } from '../../../../../../../../../../code-editor-keys';
import { useWorkbenchKeyboardScope } from '../../../../../../../../../../workbench-keyboard-scopes';
import type { FileTabMultiDiff as MultiDiffTabInput } from '../../../../../../../../../file-tab-inputs';
import {
	useFileOverlayHostChanges,
	useFileOverlayHostContents,
	useFileOverlayHostPlatform,
} from '../../../../../../contexts/file-overlay-host-store';
import { useMultiDiffActions } from './hooks/useMultiDiffActions';
import { useMultiDiffEntries } from './hooks/useMultiDiffEntries';
import styles from './FileTabMultiDiff.module.css';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;

interface FileTabMultiDiffProps {
	readonly documents: CodeEditorOverlayDocuments;
	readonly multiDiff: MultiDiffTabInput;
	readonly runtime: CodeEditorRuntime;
	readonly tabId: string;
}

/**
 * A multi-diff tab, as VS Code's multi-diff editor follows a Source Control group: every change of
 * the group in one list, which follows the group as it changes, keeps its view under the tab, and
 * scrolls to the change an open names, once for that open. Its title adds VS Code's Collapse All
 * Diffs or Expand All Diffs. An empty group says so; nothing shows until the group's rows are read.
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
	const entries = useMultiDiffEntries(documents, changes, multiDiff);
	const [handle, setHandle] = useState<CodeEditorMultiDiffHandle | null>(null);
	useMultiDiffActions(handle);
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
					entries={entries}
					onHandle={setHandle}
					runtime={runtime}
					viewStateKey={tabId}
					viewStates={documents.multiDiffViewStates}
				/>
			)}
			{entries?.length === 0 ? (
				<p className={styles['empty']}>{intl.formatMessage(fileOverlayMessages.noChangedFiles)}</p>
			) : null}
		</div>
	);
}
