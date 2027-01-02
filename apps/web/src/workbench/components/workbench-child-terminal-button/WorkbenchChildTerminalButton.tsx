import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { withLaterNewTabChoices } from '@orchbee/tab-strip';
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
import { newTabMenuEntries } from '../../utils/newTabMenuEntries';
import { WorkbenchActionDropdownMenuContent } from '../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import styles from './WorkbenchChildTerminalButton.module.css';

interface WorkbenchChildTerminalButtonProps {
	readonly creation: WorkbenchChildTerminalCreation;
}

/**
 * A Panel bottom bar's New child terminal, drawn as the Tab strip's + ⌄, two tiles side by side: +
 * starts one with the default launch profile, and ⌄, or a right-click on either, lists the launch
 * profiles and Agents of the New Tab menu. With the default profile the only choice, + stands alone.
 * Its tooltips and menu open above it, away from the Panel's edge.
 */
export function WorkbenchChildTerminalButton({
	creation,
}: WorkbenchChildTerminalButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [menuOpen, setMenuOpen] = useState(false);
	const [opened, setOpened] = useState(creation.sections);
	const name = intl.formatMessage(workbenchMessages.panelNewChildTerminal);
	const menuName = intl.formatMessage(workbenchMessages.panelNewChildTerminalMenu);
	// The open menu keeps the rows it opened with.
	const sections =
		menuOpen && opened !== undefined
			? withLaterNewTabChoices(opened, creation.sections ?? [])
			: creation.sections;
	const onOpenChange = (open: boolean) => {
		if (open) {
			creation.lookForAgents('list');
			setOpened(creation.sections);
		}
		setMenuOpen(open);
	};
	const openMenu = (event: MouseEvent) => {
		// The bottom bar offers no menu of its own here.
		event.preventDefault();
		event.stopPropagation();
		if (sections !== undefined) onOpenChange(true);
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
			{sections === undefined ? null : (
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
						entries={newTabMenuEntries(sections)}
						side='top'
					/>
				</DropdownMenu>
			)}
		</div>
	);
}
