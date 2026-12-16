import type { TabModel } from '@orchbee/tab-strip';
import { DropdownMenu, DropdownMenuTrigger } from '@orchbee/ui/components';
import * as React from 'react';
import { createPortal } from 'react-dom';

import type { WorkbenchActionMenuGroup } from '../../../../types/workbench-action-menu';
import { WorkbenchActionDropdownMenuContent } from '../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import styles from './TabMoveMenu.module.css';

interface TabMoveMenuProps {
	readonly groups: readonly WorkbenchActionMenuGroup[];
	readonly onClose: () => void;
	/** The Tab row, whose Tab the menu opens below, or whose start while the Tab is out of sight. */
	readonly row: HTMLElement;
	readonly tabId: string;
	/** The row's Tabs, which a Tab that leaves while the menu is open leaves without it. */
	readonly tabModel: TabModel;
}

/**
 * The keyboard's Move to menu of a whole Tab, open while it is the Tab the window's menu names: the
 * Tab's Move to list below the Tab in its row, with the first row that can be chosen highlighted. A
 * Tab inside a collapsed group has the menu below the row's start instead; a Tab that leaves the row,
 * moved or closed elsewhere, closes it. A chosen row moves the Tab, which then takes the keyboard;
 * Escape closes the menu and gives the keyboard back to the Tab, or to the row's focusable item.
 */
export function TabMoveMenu({
	groups,
	onClose,
	row,
	tabId,
	tabModel,
}: TabMoveMenuProps): React.ReactNode {
	const present = React.useSyncExternalStore(tabModel.subscribe, () =>
		tabModel.getSnapshot().tabs.some((tab) => tab.id === tabId),
	);
	// The Tab's element belongs to the Tab strip, which draws it; the menu's anchor joins it there.
	const [holder, setHolder] = React.useState<HTMLElement | null>(null);
	React.useLayoutEffect(() => {
		if (!present) {
			onClose();
			return;
		}
		const tab = [...row.querySelectorAll<HTMLElement>('[data-tab-id]')].find(
			(element) => element.dataset['tabId'] === tabId,
		);
		setHolder(tab ?? row);
	}, [onClose, present, row, tabId]);
	if (holder === null || !present) return null;
	return createPortal(
		<DropdownMenu
			open
			onOpenChange={(open, details) => {
				if (open) return;
				onClose();
				if (details.reason !== 'escape-key') return;
				const item =
					holder === row
						? row.querySelector<HTMLElement>('[data-tab-strip-roving-key][tabindex="0"]')
						: holder;
				item?.focus();
			}}
		>
			<DropdownMenuTrigger
				nativeButton={false}
				render={<span aria-hidden className={styles['anchor']} tabIndex={-1} />}
			/>
			<WorkbenchActionDropdownMenuContent
				align='start'
				entries={groups.map((group) => ({ ...group, kind: 'group' }))}
				finalFocus={false}
				highlightFirst
				side='bottom'
			/>
		</DropdownMenu>,
		holder,
	);
}
