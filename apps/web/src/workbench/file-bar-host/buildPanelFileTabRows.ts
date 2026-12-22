import { fileExplorerMessages, fileSearchMessages } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';

import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import type { WorkbenchActionMenuCommand } from '../types/workbench-action-menu';
import {
	fileOverlayMenuCommands,
	type FileOverlayMenuItem,
	type FileOverlayMenuOptions,
} from './file-overlay-menus';

/** Where a file is, which VS Code's tab menu copies and shows: the rows a Tab of one file adds. */
const PATH_ROWS: readonly { readonly icon: ProductIconName; readonly item: FileOverlayMenuItem }[] =
	[
		{
			icon: 'copy',
			item: {
				actionId: WORKBENCH_ACTION_IDS.copyFileOverlayTabPath,
				label: fileExplorerMessages.copyPath,
				target: 'tab',
			},
		},
		{
			icon: 'copy',
			item: {
				actionId: WORKBENCH_ACTION_IDS.copyFileOverlayTabRelativePath,
				label: fileExplorerMessages.copyRelativePath,
				target: 'tab',
			},
		},
		{
			icon: 'folder-opened',
			item: {
				actionId: WORKBENCH_ACTION_IDS.revealFileOverlayTabInOS,
				label: fileExplorerMessages.revealInOS,
				target: 'tab',
			},
		},
		{
			icon: 'files',
			item: {
				actionId: WORKBENCH_ACTION_IDS.revealFileOverlayTabInExplorer,
				label: fileSearchMessages.revealInExplorer,
				target: 'tab',
			},
		},
	];

/**
 * The rows a Tab's menu adds for the one file it shows, as the menu opens; like the menu's own rows,
 * they show no keys, which leaves their words room.
 */
export function buildPanelFileTabRows(
	options: FileOverlayMenuOptions,
): readonly WorkbenchActionMenuCommand[] {
	return PATH_ROWS.flatMap(({ icon, item }) =>
		fileOverlayMenuCommands([item], 'context-menu', options).map(
			({ disabled, id, label, run }) => ({
				disabled,
				icon,
				id,
				kind: 'command' as const,
				label,
				onSelect: run,
			}),
		),
	);
}
