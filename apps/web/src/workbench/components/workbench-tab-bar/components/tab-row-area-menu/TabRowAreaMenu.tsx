import { useOrchbeeIntl, workbenchMessages, workbenchTabMessages } from '@orchbee/i18n';
import type { TabStripNewTabSection } from '@orchbee/tab-strip';
import {
	Button,
	DropdownMenu,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchActionMenuEntry } from '../../../../types/workbench-action-menu';
import { newTabMenuEntries } from '../../../../utils/new-tab-menu';
import { WorkbenchActionDropdownMenuContent } from '../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import styles from './TabRowAreaMenu.module.css';

interface TabRowAreaMenuProps {
	/** Reads the Area's rows as the menu opens; absent for a Workspace's only docked Area of Tabs. */
	readonly entries: (() => readonly WorkbenchActionMenuEntry[]) | undefined;
	/** The New Tab menu, where the row has no room for its button. */
	readonly newTabSections: readonly TabStripNewTabSection[] | undefined;
	/** Shows the other Areas again; present only in the row of the Area that is maximized. */
	readonly onRestore: (() => void) | undefined;
}

/**
 * The ⋯ at the end of a docked Area's Tab row, the row's only one: the New Tab menu of a row too narrow
 * for its button, then what can be done with the whole Area. Before it stands Restore while the Area
 * is maximized: a maximized Area looks as a Workspace's only one does, so the button says that the
 * others are out of sight and brings them back, as a maximized Panel's does in its title bar.
 */
export function TabRowAreaMenu({
	entries,
	newTabSections,
	onRestore,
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
	const onOpenChange = (next: boolean) => {
		if (next) for (const section of newTabSections ?? []) section.onMenuOpen?.();
		setOpen(next);
	};
	const restore = intl.formatMessage(workbenchMessages.areasRestore);
	const more = intl.formatMessage(workbenchMessages.areasMenu);
	return (
		<>
			{onRestore === undefined ? null : (
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								aria-label={restore}
								className={styles['restore']}
								data-slot='workbench-area-restore'
								size='icon-sm'
								variant='ghost'
								onClick={onRestore}
							/>
						}
					>
						<ProductIcon name='screen-normal' />
					</TooltipTrigger>
					<TooltipContent side='bottom'>{restore}</TooltipContent>
				</Tooltip>
			)}
			{/* The button names itself under the pointer, except while its menu stands there. */}
			<Tooltip disabled={open}>
				<DropdownMenu onOpenChange={onOpenChange} open={open}>
					<DropdownMenuTrigger
						render={
							<TooltipTrigger
								render={
									<Button
										aria-label={more}
										className={styles['more']}
										size='icon-sm'
										variant='ghost'
									/>
								}
							/>
						}
					>
						<ProductIcon name='ellipsis' />
					</DropdownMenuTrigger>
					<WorkbenchActionDropdownMenuContent align='end' entries={open ? rows() : []} />
				</DropdownMenu>
				<TooltipContent side='bottom'>{more}</TooltipContent>
			</Tooltip>
		</>
	);
}
