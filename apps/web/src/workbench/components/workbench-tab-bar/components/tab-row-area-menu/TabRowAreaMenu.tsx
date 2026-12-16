import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button, DropdownMenu, DropdownMenuTrigger, ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchActionMenuEntry } from '../../../../types/workbench-action-menu';
import { WorkbenchActionDropdownMenuContent } from '../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';

/** The ⋯ at the end of a docked Area's Tab row, which opens the Area's menu with its rows as they are now. */
export function TabRowAreaMenu({
	entries,
}: {
	readonly entries: () => readonly WorkbenchActionMenuEntry[];
}): React.ReactNode {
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
			<WorkbenchActionDropdownMenuContent align='end' entries={open ? entries() : []} />
		</DropdownMenu>
	);
}
