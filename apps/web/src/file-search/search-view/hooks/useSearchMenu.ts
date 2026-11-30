import type { ActionExecution, ActionInvocationSource } from '@orchbee/actions';
import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { RefObject } from 'react';

import { FILE_SEARCH_ACTION_IDS } from '../../../file-search-actions';
import {
	useVirtualTreeMenu,
	type VirtualTreeContextMenuEvent,
	type VirtualTreeMenuGroup,
	type VirtualTreeMenuItem,
	type VirtualTreeMenuState,
} from '../../../virtual-tree';
import type { SearchTreeItem } from '../types/search-tree-item';
import type { SearchActions } from './useSearchActions';

/** VS Code's results menu by its groups: the commands Orchbee offers of each. */
const SEARCH_MENU = [
	[
		{ id: FILE_SEARCH_ACTION_IDS.replace, title: fileSearchMessages.viewReplace },
		{ id: FILE_SEARCH_ACTION_IDS.replaceAllInFile, title: fileSearchMessages.viewReplaceAll },
		{ id: FILE_SEARCH_ACTION_IDS.replaceAllInFolder, title: fileSearchMessages.viewReplaceAll },
		{ id: FILE_SEARCH_ACTION_IDS.restrictToFolder, title: fileSearchMessages.restrictToFolder },
	],
	[{ id: FILE_SEARCH_ACTION_IDS.copyPath, title: fileSearchMessages.copyPath }],
] as const;

/** Runs an Action chosen from the menu and says its refusal or failure. */
export type SearchReportActionOutcome = (
	source: ActionInvocationSource,
	start: () => ActionExecution<unknown>,
) => void;

interface SearchMenuOptions {
	readonly actions: SearchActions;
	readonly report: SearchReportActionOutcome;
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	readonly treeReference: RefObject<HTMLElement | null>;
}

/**
 * The results' context menu, as VS Code's: the commands its row offers, each with its keys, for the
 * row alone, since a request focuses its row and leaves the selection as it is. A row that offers
 * none, and the empty space below the rows, show no menu.
 */
export function useSearchMenu({
	actions,
	report,
	shortcutLabelForAction,
	treeReference,
}: SearchMenuOptions): VirtualTreeMenuState<string, SearchTreeItem> {
	const intl = useOrchbeeIntl();
	return useVirtualTreeMenu(
		treeReference,
		({
			row,
		}: VirtualTreeContextMenuEvent<string, SearchTreeItem>): readonly VirtualTreeMenuGroup[] => {
			if (row === null) return [];
			const input = { row: row.key };
			const invocation = { scope: actions.scope, source: 'context-menu' } as const;
			return SEARCH_MENU.flatMap((group) => {
				const items = group.flatMap(({ id, title }): VirtualTreeMenuItem[] => {
					const resolved = actions.runtime.resolveAction(id, input, invocation);
					if (resolved === null) return [];
					return [
						{
							disabled: resolved.availability.kind === 'disabled',
							id,
							label: intl.formatMessage(title),
							run: () =>
								report(invocation.source, () => actions.runtime.execute(id, input, invocation)),
							shortcut: shortcutLabelForAction(id),
						},
					];
				});
				return items.length === 0 ? [] : [items];
			});
		},
	);
}
