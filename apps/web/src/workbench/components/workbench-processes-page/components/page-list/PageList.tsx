import { ContextMenu, ContextMenuTrigger } from '@orchbee/ui/components';
import type * as React from 'react';

import {
	VirtualTree,
	type VirtualTreeModel,
	type VirtualTreeOpenEvent,
	type VirtualTreeRow,
	type VirtualTreeRowLead,
	type VirtualTreeRowState,
} from '../../../../../virtual-tree';
import type { WorkbenchShortcutPlatform } from '../../../../types/workbench-shortcut-platform';
import { WorkbenchActionContextMenuContent } from '../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import type { PageRowMenu } from '../../hooks/usePageRowMenu';
import styles from './PageList.module.css';

/** The commands of the page's lists in the shortcut catalog, and the list's own keys. */
const KEYBOARD_SCOPE = { widget: 'processes-page' };
/**
 * Every row starts at its tile's start with the room of a fold's chevron, so that all of them stand
 * under the headings and a name starts where every list's first level does.
 */
const LEAD: VirtualTreeRowLead = { content: null, depth: 0, twistie: true };

function renderLead(): VirtualTreeRowLead {
	return LEAD;
}

interface PageListProps<Item> {
	/** The list's accessible name. */
	readonly label: string;
	readonly menu: PageRowMenu<Item>;
	readonly onMenuOpenChange: (open: boolean) => void;
	/** What a press on a row does besides choosing it; absent where that is all. */
	readonly onOpen?: ((event: VirtualTreeOpenEvent<string, Item>) => void) | undefined;
	/** The person moved over the rows, or pressed a key among them. */
	readonly onTouch?: (() => void) | undefined;
	readonly platform: WorkbenchShortcutPlatform;
	readonly renderRow: (
		row: VirtualTreeRow<string, Item>,
		state: VirtualTreeRowState,
	) => React.ReactNode;
	/** Read for every row whenever it changes identity. */
	readonly rowHeight: (row: VirtualTreeRow<string, Item>) => number;
	readonly tree: VirtualTreeModel<string, Item>;
	readonly treeReference: React.RefObject<HTMLDivElement | null>;
}

/** One of the page's lists with the menu of its rows. It fills the room its container leaves it. */
export function PageList<Item>({
	label,
	menu,
	onMenuOpenChange,
	onOpen,
	onTouch,
	platform,
	renderRow,
	rowHeight,
	tree,
	treeReference,
}: PageListProps<Item>): React.ReactNode {
	return (
		<ContextMenu onOpenChange={onMenuOpenChange}>
			<ContextMenuTrigger
				className={styles['root']}
				onContextMenu={menu.onTriggerContextMenu}
				onKeyDownCapture={onTouch}
				onPointerMove={onTouch}
			>
				<VirtualTree
					keyboardScope={KEYBOARD_SCOPE}
					label={label}
					maxStickyRows={0}
					model={tree}
					multipleSelection={false}
					platform={platform}
					renderLead={renderLead}
					renderRow={renderRow}
					rowHeight={rowHeight}
					treeReference={treeReference}
					onContextMenu={menu.onListContextMenu}
					onOpen={onOpen}
				/>
			</ContextMenuTrigger>
			{menu.contextEntries.length === 0 ? null : (
				<WorkbenchActionContextMenuContent
					entries={menu.contextEntries}
					finalFocus={menu.finalFocus}
				/>
			)}
		</ContextMenu>
	);
}
