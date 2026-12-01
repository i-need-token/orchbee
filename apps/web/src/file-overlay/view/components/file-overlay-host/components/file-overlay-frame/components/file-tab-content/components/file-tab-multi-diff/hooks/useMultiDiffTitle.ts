import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, sourceControlMessages, workbenchMessages } from '@orchbee/i18n';
import { useEffect, useMemo } from 'react';

import type { CodeEditorMultiDiffHandle } from '../../../../../../../../../../../code-editor';
import type {
	FileOverlayMenuCommand,
	FileOverlayMenuEntry,
} from '../../../../../../../../../file-overlay-contract';
import {
	useFileOverlayHostChangeDiffView,
	useFileOverlayHostDiffView,
	useFileOverlayHostEditor,
} from '../../../../../../../contexts/file-overlay-host-store';
import { useFileTabDiffView } from '../../../hooks/useFileTabDiffView';
import {
	useFileTabMenuCommands,
	type FileTabMenuItem,
} from '../../../hooks/useFileTabMenuCommands';
import {
	useFileTabTitleButtons,
	type FileTabTitleItem,
} from '../../../hooks/useFileTabTitleButtons';
import { MULTI_DIFF_ACTION_IDS } from '../constants/multi-diff-action-ids';
import { MULTI_DIFF_TITLE_ITEMS, STASH_TITLE_ITEMS } from '../constants/multi-diff-title-items';

const CATEGORY = { id: 'view', title: workbenchMessages.actionCategoryView };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };

const RESIZE_ALL: readonly FileTabMenuItem[] = [
	{
		actionId: MULTI_DIFF_ACTION_IDS.resizeAll,
		id: 'multiDiffEditor.toggleSyncSplitView',
		input: undefined,
		label: fileOverlayMessages.resizeAllDiffs,
	},
];

const VIEW_MODES: readonly FileTabMenuItem[] = [
	{
		actionId: MULTI_DIFF_ACTION_IDS.arrangeFiles,
		id: 'multiDiffEditor.viewFileListAsList',
		input: { viewMode: 'list' },
		label: sourceControlMessages.viewAsList,
	},
	{
		actionId: MULTI_DIFF_ACTION_IDS.arrangeFiles,
		id: 'multiDiffEditor.viewFileListAsTree',
		input: { viewMode: 'tree' },
		label: sourceControlMessages.viewAsTree,
	},
];

const POSITIONS: readonly FileTabMenuItem[] = [
	{
		actionId: MULTI_DIFF_ACTION_IDS.arrangeFiles,
		id: 'multiDiffEditor.positionFileListLeft',
		input: { position: 'left' },
		label: fileOverlayMessages.fileListLeft,
	},
	{
		actionId: MULTI_DIFF_ACTION_IDS.arrangeFiles,
		id: 'multiDiffEditor.positionFileListRight',
		input: { position: 'right' },
		label: fileOverlayMessages.fileListRight,
	},
];

const SEPARATOR: FileOverlayMenuEntry = { id: 'position', kind: 'separator' };

/**
 * The shown multi-diff's title: its buttons in the order of VS Code's `navigation` group, among them
 * Toggle Files with the menu that arranges the list, and in More Actions the Diff View submenu and
 * Resize All Diffs Together.
 */
export function useMultiDiffTitle(handle: CodeEditorMultiDiffHandle | null): void {
	const { renderSideBySide, syncSplitView } = useFileOverlayHostDiffView();
	const changeDiffView = useFileOverlayHostChangeDiffView();
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const menuCommands = useFileTabMenuCommands();
	const toggle = useMemoizedFn(() => changeDiffView({ syncSplitView: !syncSplitView }));
	const availability = useMemoizedFn(
		(): ActionAvailability =>
			renderSideBySide ? { checked: syncSplitView, kind: 'enabled' } : HIDDEN,
	);
	useEffect(() => {
		const registration = actionRuntime.register(
			actionScope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'diff-view',
					mode: 'foreground',
				},
				// VS Code's command is in the menu alone.
				getAvailability: ({ source }) => (source === 'command-surface' ? HIDDEN : availability()),
				handler: {
					execute: (context) => {
						context.markCommitted();
						toggle();
						return COMPLETED;
					},
				},
				// VS Code parity: multiDiffEditor.toggleSyncSplitView.
				id: MULTI_DIFF_ACTION_IDS.resizeAll,
				input: noActionInput,
				title: fileOverlayMessages.resizeAllDiffs,
			}),
		);
		return () => registration.dispose();
	}, [actionRuntime, actionScope, availability, toggle]);
	const resizeAll = useMemoizedFn((): readonly FileOverlayMenuCommand[] =>
		menuCommands(RESIZE_ALL),
	);
	useFileTabDiffView(handle, resizeAll);
	const fileListMenu = useMemoizedFn((): readonly FileOverlayMenuEntry[] => [
		...menuCommands(VIEW_MODES),
		SEPARATOR,
		...menuCommands(POSITIONS),
	]);
	const items = useMemo(
		(): readonly FileTabTitleItem[] => [
			STASH_TITLE_ITEMS.apply,
			MULTI_DIFF_TITLE_ITEMS.previous,
			STASH_TITLE_ITEMS.drop,
			MULTI_DIFF_TITLE_ITEMS.next,
			MULTI_DIFF_TITLE_ITEMS.collapseAll,
			MULTI_DIFF_TITLE_ITEMS.expandAll,
			{
				actionId: MULTI_DIFF_ACTION_IDS.toggleFiles,
				icon: 'list-flat',
				id: 'multiDiffEditor.toggleFileList',
				input: undefined,
				label: fileOverlayMessages.toggleFiles,
				menu: { entries: fileListMenu, label: fileOverlayMessages.fileListMenu },
			},
		],
		[fileListMenu],
	);
	useFileTabTitleButtons(items);
}
