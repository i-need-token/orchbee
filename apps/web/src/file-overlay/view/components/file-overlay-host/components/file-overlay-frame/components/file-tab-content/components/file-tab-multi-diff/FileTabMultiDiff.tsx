import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, resolveOrchbeeLocale, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import type {
	CodeEditorMultiDiffHandle,
	CodeEditorOverlayDocuments,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import { fileNameComparer } from '../../../../../../../../../../file-session';
import type { FileTabChangeList } from '../../../../../../../../../file-tab-inputs';
import { fileTabId, unsavedListedTabs } from '../../../../../../../../../model';
import {
	useFileOverlayHostChanges,
	useFileOverlayHostChangeDiffView,
	useFileOverlayHostContents,
	useFileOverlayHostDiffView,
	useFileOverlayHostOfferContentFocus,
	useFileOverlayHostPlatform,
	useFileOverlayHostPublishTextEditor,
	useFileOverlayHostStore,
} from '../../../../../../contexts/file-overlay-host-store';
import { FileTabEditorSurface } from '../file-tab-editor-surface/FileTabEditorSurface';
import { MultiDiffColumn } from './components/multi-diff-column/MultiDiffColumn';
import { MultiDiffFileList } from './components/multi-diff-file-list/MultiDiffFileList';
import styles from './FileTabMultiDiff.module.css';
import { useMultiDiffActions } from './hooks/useMultiDiffActions';
import { useMultiDiffEntries } from './hooks/useMultiDiffEntries';
import { useMultiDiffFileList } from './hooks/useMultiDiffFileList';
import { useMultiDiffTitle } from './hooks/useMultiDiffTitle';
import { useStashActions } from './hooks/useStashActions';
import { listedChanges } from './utils/listedChanges';
import { multiDiffFileRows, multiDiffFilesOf } from './utils/multi-diff-file-rows';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;

const subscribeToNothing = (): (() => void) => () => undefined;

interface FileTabMultiDiffProps {
	readonly documents: CodeEditorOverlayDocuments;
	readonly multiDiff: FileTabChangeList;
	readonly runtime: CodeEditorRuntime;
	/** The documents its files' versions in Git are held from. */
	readonly scope: CodeEditorOverlayDocuments;
	readonly tabId: string;
}

/**
 * A multi-diff tab, as VS Code's multi-diff editor follows a Source Control group or shows a commit or
 * a stash: every change of it in one list, which follows the group as it changes, keeps its view under
 * the tab, and scrolls to the change an open names, once for that open. The right side of a file as it
 * is in its folder takes edits, which the file's own tab keeps and asks to save, so the list's tab never
 * asks; the editor's commands and the info row follow the active file. A list of the files stands beside
 * the diffs, whose order it gives. The title adds VS Code's actions of a multi-diff and of a stash, and
 * each file's header those of the group and Open File. An empty list says so, and one not read yet that
 * it loads.
 */
export function FileTabMultiDiff({
	documents,
	multiDiff,
	runtime,
	scope,
	tabId,
}: FileTabMultiDiffProps): ReactNode {
	const intl = useOrchbeeIntl();
	const changes = useFileOverlayHostChanges();
	const contents = useFileOverlayHostContents();
	const diffView = useFileOverlayHostDiffView();
	const changeDiffView = useFileOverlayHostChangeDiffView();
	const showWhitespace = useMemoizedFn(() => changeDiffView({ ignoreTrimWhitespace: false }));
	const platform = useFileOverlayHostPlatform();
	const diffsReference = useRef<HTMLDivElement>(null);
	// Another open of the same list may only name another change to reveal.
	const [list, setList] = useState(multiDiff);
	if (list !== multiDiff && fileTabId(list, undefined) !== fileTabId(multiDiff, undefined)) {
		setList(multiDiff);
	}
	const listing = useMultiDiffEntries(documents, scope, contents, changes, list, tabId);
	const tabs = useFileOverlayHostStore((state) => state.tabs.tabs);
	// The list's changes are read as its entries follow them.
	const unsavedKeys = useMemo(
		() => new Set(listing === null ? [] : unsavedListedTabs(list, tabs, changes).keys()),
		[changes, list, listing, tabs],
	);
	const compareNames = useMemo(
		() => fileNameComparer(resolveOrchbeeLocale([intl.locale])),
		[intl.locale],
	);
	const { hidden, position, viewMode } = diffView.fileList;
	const rows = useMemo(
		() =>
			listing === null
				? null
				: multiDiffFileRows(listing.entries, viewMode, listing.place, compareNames),
		[compareNames, listing, viewMode],
	);
	const entries = useMemo(() => (rows === null ? null : multiDiffFilesOf(rows)), [rows]);
	// The view moves from list to list, and a handle is its tab's alone.
	const [held, setHeld] = useState<{
		readonly handle: CodeEditorMultiDiffHandle;
		readonly tabId: string;
	} | null>(null);
	const onHandle = useMemoizedFn((next: CodeEditorMultiDiffHandle | null) => {
		setHeld(next === null ? null : { handle: next, tabId });
	});
	const handle = held?.tabId === tabId ? held.handle : null;
	const { actions, openDiff } = useMultiDiffActions(handle, list, tabId);
	useStashActions(list.kind === 'stash-diff' ? list : null, tabId);
	const fileListReference = useMultiDiffFileList(handle);
	useMultiDiffTitle(handle);
	const subscribe = handle?.subscribe ?? subscribeToNothing;
	const focusable = useSyncExternalStore(subscribe, () => handle?.focusable() === true);
	const takeKeys = useMemoizedFn(() => handle?.focus());
	useFileOverlayHostOfferContentFocus(tabId, focusable ? takeKeys : null);
	const modified = useSyncExternalStore(subscribe, () => handle?.modified() ?? null);
	const activeKey = useSyncExternalStore(subscribe, () => handle?.activeKey() ?? null);
	const active =
		changes === null || listing === null || modified === null
			? undefined
			: listedChanges(changes, list)?.find(({ resource }) => resource.path === activeKey);
	const commands = handle?.commands ?? null;
	useFileOverlayHostPublishTextEditor({
		main: modified,
		side: active?.modified ?? null,
		whole: commands,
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
		<div className={styles['root']} data-file-list={position}>
			<div className={styles['diffs']}>
				<FileTabEditorSurface commands={commands} main={modified} mixed ref={diffsReference}>
					{entries === null ? null : (
						<runtime.CodeEditorMultiDiffView
							actions={actions}
							entries={entries}
							onHandle={onHandle}
							onOpenDiff={openDiff}
							onShowWhitespace={showWhitespace}
							options={diffView}
							runtime={runtime}
							syncSplitView={diffView.syncSplitView}
							unsavedKeys={unsavedKeys}
							viewStateKey={tabId}
							viewStates={documents.multiDiffViewStates}
						/>
					)}
				</FileTabEditorSurface>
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
			{hidden || listing === null || rows === null ? null : (
				<MultiDiffColumn>
					<MultiDiffFileList
						handle={handle}
						place={listing.place}
						platform={platform}
						ref={fileListReference}
						rows={rows}
						showsFolders={viewMode === 'list'}
					/>
				</MultiDiffColumn>
			)}
		</div>
	);
}
