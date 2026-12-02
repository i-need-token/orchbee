import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	Button,
	DropdownMenu,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { WORKBENCH_MAXIMUM_CHILD_PRESENTATIONS_PER_PANEL } from '@orchbee/workbench-client-protocol';
import type { ReactNode } from 'react';
import type {
	WorkbenchActionMenuEntry,
	WorkbenchActionMenuGroup,
} from '../../types/workbench-action-menu';
import { WorkbenchActionDropdownMenuContent } from '../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import styles from './WorkbenchChildTerminalButton.module.css';

export function WorkbenchChildTerminalButton({
	count,
	choices,
	showLabel = false,
}: {
	readonly count: number;
	readonly choices: readonly WorkbenchActionMenuGroup[];
	readonly showLabel?: boolean;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const full = count >= WORKBENCH_MAXIMUM_CHILD_PRESENTATIONS_PER_PANEL;
	const label = intl.formatMessage(workbenchMessages.panelNewChildTerminal);
	const hint = full ? intl.formatMessage(workbenchMessages.panelChildTerminalsFull) : label;
	const button = (
		<Button
			aria-disabled={full || undefined}
			aria-label={hint}
			className={styles['button']}
			size={showLabel ? 'sm' : 'icon-sm'}
			variant='ghost'
		/>
	);
	const content = (
		<>
			<ProductIcon name='add' />
			{showLabel ? intl.formatMessage(workbenchMessages.titleRowChildTerminal) : null}
		</>
	);
	const entries = choices.flatMap((group, index): WorkbenchActionMenuEntry[] => [
		...(index === 0 ? [] : [{ id: group.id + '-separator', kind: 'separator' } as const]),
		{ ...group, kind: 'group' },
	]);
	return (
		<Tooltip>
			{full ? (
				<TooltipTrigger render={button}>{content}</TooltipTrigger>
			) : (
				<DropdownMenu>
					<DropdownMenuTrigger render={<TooltipTrigger render={button} />}>
						{content}
					</DropdownMenuTrigger>
					<WorkbenchActionDropdownMenuContent align='start' entries={entries} />
				</DropdownMenu>
			)}
			<TooltipContent side={showLabel ? 'bottom' : 'top'}>{hint}</TooltipContent>
		</Tooltip>
	);
}
