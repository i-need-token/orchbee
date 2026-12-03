import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { WORKBENCH_MAXIMUM_CHILD_PRESENTATIONS_PER_PANEL } from '@orchbee/workbench-client-protocol';
import { useState, type MouseEvent, type ReactNode } from 'react';

import type { WorkbenchChildTerminalCreation } from '../../types/workbench-child-terminal-creation';
import { WorkbenchActionDropdownMenuContent } from '../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import styles from './WorkbenchChildTerminalButton.module.css';

interface WorkbenchChildTerminalButtonProps {
	/** The child terminals the Panel holds; at sixteen it takes no more. */
	readonly count: number;
	readonly creation: WorkbenchChildTerminalCreation;
	/** Words after +, where the button stands beside the New Tab button and needs telling apart. */
	readonly label?: string | undefined;
	/** Where its tooltips and menu open, away from the edge the button stands at. */
	readonly side: 'bottom' | 'top';
}

/**
 * A Panel's New child terminal, drawn as the Tab strip's + ⌄: + starts one with the default launch
 * profile, and ⌄, or a right-click on either, opens every launch profile and Agent under a search
 * field. With the default profile the only choice, + stands alone. A full Panel's buttons say why it
 * takes none.
 */
export function WorkbenchChildTerminalButton({
	count,
	creation,
	label,
	side,
}: WorkbenchChildTerminalButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [menuOpen, setMenuOpen] = useState(false);
	const full = count >= WORKBENCH_MAXIMUM_CHILD_PRESENTATIONS_PER_PANEL;
	const name = intl.formatMessage(workbenchMessages.panelNewChildTerminal);
	const hint = full ? intl.formatMessage(workbenchMessages.panelChildTerminalsFull) : name;
	const menuName = intl.formatMessage(workbenchMessages.panelNewChildTerminalMenu);
	const { catalog } = creation;
	const openMenu = (event: MouseEvent) => {
		// The surrounding Tab strip or Panel offers no menu of its own here.
		event.preventDefault();
		event.stopPropagation();
		if (!full && catalog !== undefined) setMenuOpen(true);
	};
	return (
		<div className={styles['root']} data-labelled={label === undefined ? undefined : ''}>
			<Tooltip>
				<TooltipTrigger
					render={
						<button
							aria-disabled={full || undefined}
							aria-label={hint}
							className={styles['add']}
							type='button'
							onClick={() => {
								if (!full) creation.create('button');
							}}
							onContextMenu={openMenu}
						/>
					}
				>
					<ProductIcon name='add' />
					{label === undefined ? null : <span className={styles['label']}>{label}</span>}
				</TooltipTrigger>
				<TooltipContent side={side}>{hint}</TooltipContent>
			</Tooltip>
			{catalog === undefined ? null : (
				<DropdownMenu open={menuOpen} onOpenChange={(open) => setMenuOpen(open && !full)}>
					<Tooltip>
						<DropdownMenuTrigger
							render={
								<TooltipTrigger
									render={
										<button
											aria-disabled={full || undefined}
											aria-label={full ? hint : menuName}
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
						<TooltipContent side={side}>{full ? hint : menuName}</TooltipContent>
					</Tooltip>
					<WorkbenchActionDropdownMenuContent
						align='start'
						entries={[{ ...catalog, id: 'new-child-terminal', kind: 'catalog' }]}
						side={side}
					/>
				</DropdownMenu>
			)}
		</div>
	);
}
