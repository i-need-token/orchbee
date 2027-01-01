import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useState, type MouseEvent, type ReactNode } from 'react';

import type { WorkbenchChildTerminalCreation } from '../../types/workbench-child-terminal-creation';
import { withLaterChoices } from '../../utils/new-tab-menu';
import { WorkbenchActionDropdownMenuContent } from '../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import styles from './WorkbenchChildTerminalButton.module.css';

interface WorkbenchChildTerminalButtonProps {
	readonly creation: WorkbenchChildTerminalCreation;
}

/**
 * A Panel bottom bar's New child terminal, drawn as the Tab strip's + ⌄, two tiles side by side: +
 * starts one with the default launch profile, and ⌄, or a right-click on either, opens every launch
 * profile and Agent under a search field. With the default profile the only choice, + stands alone.
 * Its tooltips and menu open above it, away from the Panel's edge.
 */
export function WorkbenchChildTerminalButton({
	creation,
}: WorkbenchChildTerminalButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [menuOpen, setMenuOpen] = useState(false);
	const [opened, setOpened] = useState(creation.catalog);
	const name = intl.formatMessage(workbenchMessages.panelNewChildTerminal);
	const menuName = intl.formatMessage(workbenchMessages.panelNewChildTerminalMenu);
	// The open menu keeps the rows it opened with.
	const catalog =
		menuOpen && opened !== undefined
			? withLaterChoices(opened, creation.catalog ?? opened)
			: creation.catalog;
	const onOpenChange = (open: boolean) => {
		if (open) {
			creation.lookForAgents('list');
			setOpened(creation.catalog);
		}
		setMenuOpen(open);
	};
	const openMenu = (event: MouseEvent) => {
		// The bottom bar offers no menu of its own here.
		event.preventDefault();
		event.stopPropagation();
		if (catalog !== undefined) onOpenChange(true);
		// With no Agent found yet there may be no menu, and one installed since would make it one.
		else creation.lookForAgents('list');
	};
	return (
		<div className={styles['root']}>
			<Tooltip>
				<TooltipTrigger
					render={
						<button
							aria-label={name}
							className={styles['add']}
							type='button'
							onClick={() => creation.create('button')}
							onContextMenu={openMenu}
						/>
					}
				>
					<ProductIcon name='add' />
				</TooltipTrigger>
				<TooltipContent side='top'>{name}</TooltipContent>
			</Tooltip>
			{catalog === undefined ? null : (
				<DropdownMenu open={menuOpen} onOpenChange={onOpenChange}>
					<Tooltip>
						<DropdownMenuTrigger
							render={
								<TooltipTrigger
									render={
										<button
											aria-label={menuName}
											className={styles['menu']}
											type='button'
											onContextMenu={openMenu}
										/>
									}
								/>
							}
						>
							<ProductIcon name='chevron-down' />
						</DropdownMenuTrigger>
						<TooltipContent side='top'>{menuName}</TooltipContent>
					</Tooltip>
					<WorkbenchActionDropdownMenuContent
						align='start'
						entries={[{ ...catalog, id: 'new-child-terminal', kind: 'catalog' }]}
						side='top'
					/>
				</DropdownMenu>
			)}
		</div>
	);
}
