import { defineAction, noActionInput, type ActionAvailability } from '@orchbee/actions';
import { fileOverlayMessages, workbenchMessages } from '@orchbee/i18n';
import { useEffect } from 'react';

import type { CodeEditorMultiDiffHandle } from '../../../../../../../../../../../code-editor';
import { useFileOverlayHostEditor } from '../../../../../../../contexts/file-overlay-host-store';
import {
	useFileTabTitleButtons,
	type FileTabTitleItem,
} from '../../../hooks/useFileTabTitleButtons';

const MULTI_DIFF_ACTION_IDS = {
	collapseAll: 'file-overlay.multi-diff.collapse-all',
	expandAll: 'file-overlay.multi-diff.expand-all',
} as const;

const VIEW_CATEGORY = {
	id: 'view',
	title: workbenchMessages.actionCategoryView,
};

const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };

/** VS Code's title shows one of them, by its order 100 in the `navigation` group. */
const TITLE_ITEMS: readonly FileTabTitleItem[] = [
	{
		actionId: MULTI_DIFF_ACTION_IDS.collapseAll,
		icon: 'collapse-all',
		id: 'multiDiffEditor.collapseAll',
		input: undefined,
		label: fileOverlayMessages.collapseAllDiffs,
	},
	{
		actionId: MULTI_DIFF_ACTION_IDS.expandAll,
		icon: 'expand-all',
		id: 'multiDiffEditor.expandAll',
		input: undefined,
		label: fileOverlayMessages.expandAllDiffs,
	},
];

/**
 * VS Code's Collapse All Diffs and Expand All Diffs for the shown multi-diff, as Actions in the
 * Workbench's scope while it shows, as VS Code offers them while a multi-diff is the active editor,
 * and as its title button: Collapse All Diffs until every file is collapsed, then Expand All Diffs,
 * which a list without files shows, as all its files count as collapsed.
 */
export function useMultiDiffActions(handle: CodeEditorMultiDiffHandle | null): void {
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	useEffect(() => {
		if (handle === null) return undefined;
		const register = (collapse: boolean) =>
			actionRuntime.register(
				actionScope,
				defineAction({
					category: VIEW_CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => 'multi-diff',
						mode: 'foreground',
					},
					getAvailability: () => (handle.allCollapsed() === collapse ? HIDDEN : ENABLED),
					handler: {
						execute: (context) => {
							context.markCommitted();
							if (collapse) handle.collapseAll();
							else handle.expandAll();
							return { kind: 'completed' };
						},
					},
					// VS Code parity: multiDiffEditor.collapseAll and multiDiffEditor.expandAll.
					id: collapse ? MULTI_DIFF_ACTION_IDS.collapseAll : MULTI_DIFF_ACTION_IDS.expandAll,
					input: noActionInput,
					title: collapse
						? fileOverlayMessages.collapseAllDiffs
						: fileOverlayMessages.expandAllDiffs,
				}),
			);
		const registrations = [register(true), register(false)];
		// The list reports every change, scrolling too, so the Actions are told only when one turns.
		let collapsed = handle.allCollapsed();
		const unsubscribe = handle.subscribe(() => {
			const next = handle.allCollapsed();
			if (next === collapsed) return;
			collapsed = next;
			actionRuntime.notifyChanged();
		});
		return () => {
			unsubscribe();
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, handle]);
	useFileTabTitleButtons(TITLE_ITEMS);
}
