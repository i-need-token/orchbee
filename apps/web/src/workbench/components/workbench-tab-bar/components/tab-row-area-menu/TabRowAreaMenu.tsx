import { useOrchbeeIntl, workbenchMessages, workbenchTabMessages } from '@orchbee/i18n';
import type { TabStripNewTabSection } from '@orchbee/tab-strip';
import { Button, DropdownMenu, DropdownMenuTrigger, ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchActionMenuEntry } from '../../../../types/workbench-action-menu';
import { newTabMenuEntries } from '../../../../utils/new-tab-menu';
import { WorkbenchActionDropdownMenuContent } from '../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';

interface TabRowAreaMenuProps {
	/** Reads the Area's rows as the menu opens; absent for a Workspace's only docked Area of Tabs. */
	readonly entries: (() => readonly WorkbenchActionMenuEntry[]) | undefined;
	/** The rows of the More Actions of the file alone in the shown Tab, which come first. */
	readonly fileRows: React.ReactNode;
	/** The New Tab menu, where the row has no room for its button. */
	readonly newTabSections: readonly TabStripNewTabSection[] | undefined;
}

/**
 * The ⋯ at the end of a docked Area's Tab row, the row's only one: what else can be done with the file
 * it shows, the New Tab menu of a row too narrow for its button, then what can be done with the whole
 * Area.
 */
export function TabRowAreaMenu({
	entries,
	fileRows,
	newTabSections,
}: TabRowAreaMenuProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = React.useState(false);
	const rows = (): readonly WorkbenchActionMenuEntry[] => {
		const area = entries?.() ?? [];
		if (newTabSections === undefined) return area;
		return [
			{
				entries: () => newTabMenuEntries(newTabSections, intl),
				icon: 'add',
				id: 'new-tab',
				kind: 'menu',
				label: intl.formatMessage(workbenchTabMessages.newTab),
			},
			...(area.length === 0 ? [] : [{ id: 'new-tab-separator', kind: 'separator' } as const]),
			...area,
		];
	};
	return (
		<DropdownMenu onOpenChange={setOpen} open={open}>
			<DropdownMenuTrigger
				render={
					<Button
						aria-label={intl.formatMessage(workbenchMessages.areasMenu)}
						size='icon-sm'
						variant='ghost'
					/>
				}
			>
				<ProductIcon name='ellipsis' />
			</DropdownMenuTrigger>
			<WorkbenchActionDropdownMenuContent
				align='end'
				entries={open ? rows() : []}
				leading={fileRows}
			/>
		</DropdownMenu>
	);
}
