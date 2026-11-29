import { sessionSwitcherMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type {
	WorkbenchSessionDialog,
	WorkbenchSessionSwitcherRow,
} from '../../../../hooks/useWorkbenchSessionSwitcher';
import { formatWorkbenchSessionCalls } from '../../../../utils/formatWorkbenchSessionCalls';
import styles from './SessionSwitcherRow.module.css';

/** The mark a row shows at its end, whose press opens the row's actions. */
const ACTIONS_MARK = '[data-session-actions]';

interface SessionSwitcherRowProps {
	readonly actionsOpen: boolean;
	readonly onActionsOpenChange: (open: boolean) => void;
	readonly onDialog: (kind: Exclude<WorkbenchSessionDialog['kind'], 'new'>) => void;
	readonly onSwitch: () => void;
	readonly row: WorkbenchSessionSwitcherRow;
}

function onMark(target: EventTarget | null | undefined): boolean {
	return target instanceof Element && target.closest(ACTIONS_MARK) !== null;
}

/**
 * One Session in the switcher's menu: its press, Enter or Space shows it in this window, and its ⋯,
 * a right-click or → opens Rename…, Stop Session… and Delete Session…, which ← and Escape close. A
 * Session in the background whose Agent asks for the person shows a dot after its label.
 */
export function SessionSwitcherRow({
	actionsOpen,
	onActionsOpenChange,
	onDialog,
	onSwitch,
	row,
}: SessionSwitcherRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	let state: string | null = null;
	if (row.state === 'starting') state = intl.formatMessage(sessionSwitcherMessages.stateStarting);
	else if (row.state === 'stopping')
		state = intl.formatMessage(sessionSwitcherMessages.stateStopping);
	else if (row.state === 'stopped')
		state = intl.formatMessage(sessionSwitcherMessages.stateStopped);
	const stoppable = row.state === 'running';
	const calls = row.calls === null ? [] : formatWorkbenchSessionCalls(intl, row.label, row.calls);
	const trigger = (
		<DropdownMenuSubTrigger
			aria-description={calls.length === 0 ? undefined : calls.join('\n')}
			className={styles['row']}
			data-current={row.current || undefined}
			data-slot='session-switcher-row'
			disclosure={false}
			openOnHover={false}
			render={row.label === row.name ? undefined : <TooltipTrigger render={<div />} />}
			onClick={(event) => {
				if (!onMark(event.target)) onSwitch();
			}}
			onContextMenu={(event) => {
				event.preventDefault();
				onActionsOpenChange(true);
			}}
		>
			<span className={styles['check']}>
				{row.current ? <ProductIcon name='check' size='menu-leading' /> : null}
			</span>
			<span className={styles['label']}>{row.label}</span>
			{calls.length === 0 ? null : <span className={styles['dot']} />}
			{state === null ? null : <span className={styles['state']}>{state}</span>}
			<Tooltip>
				<TooltipTrigger
					render={<span aria-hidden='true' className={styles['actions']} data-session-actions='' />}
				>
					<ProductIcon name='ellipsis' />
				</TooltipTrigger>
				<TooltipContent side='right'>
					{intl.formatMessage(sessionSwitcherMessages.moreActions)}
				</TooltipContent>
			</Tooltip>
		</DropdownMenuSubTrigger>
	);
	return (
		<DropdownMenuSub
			open={actionsOpen}
			onOpenChange={(open, details) => {
				// A press on the row itself switches, so only the mark, a right-click or → opens it.
				if (!open) onActionsOpenChange(false);
				else if (details.reason === 'list-navigation' || onMark(details.event?.target))
					onActionsOpenChange(true);
			}}
		>
			{row.label === row.name ? (
				trigger
			) : (
				<Tooltip>
					{trigger}
					<TooltipContent side='right'>
						{intl.formatMessage(sessionSwitcherMessages.commandName, { name: row.name })}
					</TooltipContent>
				</Tooltip>
			)}
			<DropdownMenuSubContent>
				<DropdownMenuItem onClick={() => onDialog('rename')}>
					<ProductIcon name='edit' size='menu-leading' />
					{intl.formatMessage(sessionSwitcherMessages.rename)}
				</DropdownMenuItem>
				{stoppable || row.deletion !== 'never' ? <DropdownMenuSeparator /> : null}
				{stoppable ? (
					<DropdownMenuItem variant='destructive' onClick={() => onDialog('stop')}>
						<ProductIcon name='stop' size='menu-leading' />
						{intl.formatMessage(sessionSwitcherMessages.stop)}
					</DropdownMenuItem>
				) : null}
				{row.deletion === 'never' ? null : (
					<DropdownMenuItem
						disabled={row.deletion === 'stop-first'}
						variant={row.deletion === 'allowed' ? 'destructive' : 'default'}
						onClick={() => onDialog('delete')}
					>
						<ProductIcon name='trash' size='menu-leading' />
						<span className={styles['command']}>
							<span>{intl.formatMessage(sessionSwitcherMessages.delete)}</span>
							{row.deletion === 'stop-first' ? (
								<span className={styles['reason']}>
									{intl.formatMessage(sessionSwitcherMessages.deleteRunningReason)}
								</span>
							) : null}
						</span>
					</DropdownMenuItem>
				)}
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	);
}
