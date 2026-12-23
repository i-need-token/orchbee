import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import { VirtualTreeRowAction } from '../../../../../virtual-tree';
import type { WorkbenchActionMenuEntry } from '../../../../types/workbench-action-menu';
import { WorkbenchActionDropdownMenuContent } from '../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import type { RowCommand } from '../../model/rowCommand';
import styles from './RowEnd.module.css';

/** What a row offers the person who is at it. */
export interface RowTools {
	/** Whether the row has the pointer or the list's focus, where its buttons may show. */
	readonly active: boolean;
	/** The commands with a button of their own, before the `⋯` that holds them all. */
	readonly inline: () => readonly RowCommand[];
	readonly menu: {
		readonly entries: () => readonly WorkbenchActionMenuEntry[];
		readonly finalFocus: () => HTMLElement | false;
		readonly onOpenChange: (open: boolean) => void;
	};
}

interface RowEndProps {
	/** What stands here at rest. */
	readonly children: React.ReactNode;
	/** What is under way on the row, which stands here instead of anything else; null for nothing. */
	readonly status: string | null;
	/** Null for a row that does nothing. */
	readonly tools: RowTools | null;
}

/** The end of a row: how long it has run, or its buttons while the person is at it. */
export function RowEnd({ children, status, tools }: RowEndProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = React.useState(false);
	if (status !== null) {
		return (
			<span className={styles['root']}>
				<span className={styles['status']} role='status'>
					{status}
				</span>
			</span>
		);
	}
	const moreActions = intl.formatMessage(webPageMessages.moreActions);
	return (
		<span className={styles['root']} data-open={open ? '' : undefined}>
			<span className={styles['rest']}>{children}</span>
			{tools !== null && (tools.active || open) ? (
				<span className={styles['actions']}>
					{tools.inline().map(({ disabled, icon, id, label, run }) => (
						<VirtualTreeRowAction
							key={id}
							disabled={disabled}
							icon={icon}
							label={label}
							onRun={() => run('button')}
						/>
					))}
					<DropdownMenu
						onOpenChange={(shown) => {
							setOpen(shown);
							tools.menu.onOpenChange(shown);
						}}
					>
						<Tooltip>
							<DropdownMenuTrigger
								render={
									<TooltipTrigger
										render={
											<button aria-label={moreActions} className={styles['more']} type='button' />
										}
									/>
								}
							>
								<ProductIcon name='ellipsis' size='section-action' />
							</DropdownMenuTrigger>
							<TooltipContent side='bottom'>{moreActions}</TooltipContent>
						</Tooltip>
						<WorkbenchActionDropdownMenuContent
							entries={open ? tools.menu.entries() : []}
							finalFocus={tools.menu.finalFocus}
						/>
					</DropdownMenu>
				</span>
			) : null}
		</span>
	);
}
