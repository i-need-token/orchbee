import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button, DropdownMenu, DropdownMenuTrigger, ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchActionMenuEntry } from '../../../../types/workbench-action-menu';
import { WorkbenchActionDropdownMenuContent } from '../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';

interface TabRowAreaMenuProps {
	/** Reads the Area's rows as the menu opens; absent for a Workspace's only docked Area of Tabs. */
	readonly entries: (() => readonly WorkbenchActionMenuEntry[]) | undefined;
	/** The rows of the More Actions of the file alone in the shown Tab, which come first. */
	readonly fileRows: React.ReactNode;
}

/**
 * The ⋯ at the end of a docked Area's Tab row, the row's only one: what else can be done with the file
 * it shows, then with the whole Area.
 */
export function TabRowAreaMenu({ entries, fileRows }: TabRowAreaMenuProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = React.useState(false);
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
				entries={open ? (entries?.() ?? []) : []}
				leading={fileRows}
			/>
		</DropdownMenu>
	);
}
