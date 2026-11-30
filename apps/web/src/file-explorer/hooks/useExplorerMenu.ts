import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import type { RefObject } from 'react';

import {
	useVirtualTreeMenu,
	type VirtualTreeContextMenuEvent,
	type VirtualTreeMenuState,
	type VirtualTreeModel,
} from '../../virtual-tree';
import type { ExplorerItem } from '../model/explorer-item';
import type { ExplorerMenuTarget } from '../model/explorer-menus';
import type { ExplorerMenuGroup } from '../types/explorer-menu';

/** The menu a request asks for: its row's file or folder, or the root below the rows. */
function menuTarget({
	row,
}: VirtualTreeContextMenuEvent<string, ExplorerItem>): ExplorerMenuTarget {
	if (row === null) return 'root';
	return row.element.directory ? 'folder' : 'file';
}

/**
 * Whether a request asks for VS Code's alternative commands: Alt held, or Shift off a Mac, as VS
 * Code's menus read the modifiers as they open.
 */
function wantsAlternative(event: MouseEvent, platform: KeyboardShortcutPlatform): boolean {
	return event.altKey || (platform !== 'apple' && event.shiftKey);
}

/**
 * The Explorer's context menu. A request for a row selects the row unless the selection holds it,
 * and the menu is the one for the row's file or folder, or for the root on the empty space below
 * the rows, as in VS Code.
 */
export function useExplorerMenu(
	model: VirtualTreeModel<string, ExplorerItem> | null,
	treeReference: RefObject<HTMLElement | null>,
	platform: KeyboardShortcutPlatform,
	build: (target: ExplorerMenuTarget, alternative: boolean) => readonly ExplorerMenuGroup[],
): VirtualTreeMenuState<string, ExplorerItem> {
	return useVirtualTreeMenu(
		treeReference,
		(event: VirtualTreeContextMenuEvent<string, ExplorerItem>) => {
			const { row } = event;
			if (row !== null && model !== null && !model.selection.has(row.key)) {
				model.setSelection([row.key]);
			}
			return build(menuTarget(event), wantsAlternative(event.browserEvent, platform));
		},
	);
}
