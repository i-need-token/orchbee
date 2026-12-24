import {
	agentConversationComposerMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuShortcut,
	DropdownMenuTrigger,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationSendMode } from '../../../../../../../../../agent-conversation-model';
import { BusyIcon } from '../../../../../busy-icon/BusyIcon';
import { otherSendWay } from '../../utils/otherSendWay';
import styles from './SendControls.module.css';

interface SendControlsProps {
	/** Whether the Agent has a turn under way, or waits for a command the person runs. */
	readonly busy: boolean;
	/** Whether it is that command it waits for, which goes on once it no longer does. */
	readonly awaitsCommand: boolean;
	/** Whether the box holds something to send. */
	readonly filled: boolean;
	/** Whether a message can go now. */
	readonly canSend: boolean;
	/** The ways a busy Agent takes a message, its default first. */
	readonly modes: readonly ConversationSendMode[];
	readonly canStop: boolean;
	/** Whether the person asked the Agent to stop and it has not answered. */
	readonly stopping: boolean;
	/** The keys that stop the Agent, as the platform writes them. */
	readonly stopKeys: string | null;
	/** The keys that send the other common way, as the platform writes them. */
	readonly otherWayKeys: string | null;
	readonly onSend: (mode: ConversationSendMode | null) => void;
	readonly onStop: () => void;
}

const messages = agentConversationComposerMessages;

const MODES: Readonly<
	Record<
		ConversationSendMode,
		{ readonly label: MessageDescriptor; readonly icon: ProductIconName }
	>
> = {
	'after-turn': { icon: 'history', label: messages.sendAfterTurn },
	'into-turn': { icon: 'arrow-up', label: messages.sendIntoTurn },
	'stop-and-send': { icon: 'stop', label: messages.sendStopAndSend },
};

/** An icon button named by its tooltip, which shows its keys where it has them. */
function IconAction({
	disabled,
	icon,
	keys,
	label,
	onClick,
	variant,
}: {
	readonly disabled: boolean;
	readonly icon: ProductIconName;
	readonly keys: string | null;
	readonly label: string;
	readonly onClick: () => void;
	readonly variant: 'default' | 'outline';
}): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						disabled={disabled}
						size='icon-sm'
						variant={variant}
						onClick={onClick}
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			<TooltipContent>
				{label}
				{keys === null ? null : <Kbd>{keys}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}

/**
 * Sending and stopping, at the input box's bottom end. An idle Agent's box sends; a busy Agent's
 * empty box stops it. A busy Agent's filled box sends its default way, which the button names, with
 * the other ways it takes a message beside it, the common one with the keys that send it, and stopping
 * shrinks to an icon. A stop the Agent has not answered says so in place of the stop button. One that
 * waits for the person's own command takes a message only after that, and leaving off to wait stops
 * nothing, so the button only takes no second click until the Agent has answered.
 */
export function SendControls({
	awaitsCommand,
	busy,
	canSend,
	canStop,
	filled,
	modes,
	onSend,
	onStop,
	otherWayKeys,
	stopKeys,
	stopping,
}: SendControlsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const stopLabel = intl.formatMessage(awaitsCommand ? messages.stopWaiting : messages.stop);
	const otherWays = intl.formatMessage(messages.otherWays);
	let stop: ReactNode = null;
	if (busy && stopping && !awaitsCommand) {
		stop = (
			<span className={styles['stopping']} role='status'>
				<BusyIcon />
				{intl.formatMessage(messages.stopping)}
			</span>
		);
	} else if (busy && canStop) {
		stop = (
			<IconAction
				disabled={stopping}
				icon='stop'
				keys={stopKeys}
				label={stopLabel}
				variant={filled ? 'outline' : 'default'}
				onClick={onStop}
			/>
		);
	}
	const [main, ...others] = busy ? modes : [];
	const other = otherSendWay(modes);
	if (main === undefined || !filled) {
		if (busy && !filled && stop !== null) return <div className={styles['root']}>{stop}</div>;
		return (
			<div className={styles['root']}>
				<IconAction
					disabled={!filled || !canSend}
					icon='arrow-up'
					keys={null}
					label={intl.formatMessage(messages.send)}
					variant='default'
					onClick={() => onSend(null)}
				/>
				{stop}
			</div>
		);
	}
	return (
		<div className={styles['root']} data-worded=''>
			<div className={styles['split']}>
				<Button disabled={!canSend} size='sm' variant='default' onClick={() => onSend(main)}>
					<ProductIcon name={MODES[main].icon} />
					{intl.formatMessage(awaitsCommand ? messages.sendAfterCommand : MODES[main].label)}
				</Button>
				{others.length === 0 ? null : (
					<DropdownMenu>
						<Tooltip>
							<TooltipTrigger
								render={
									<DropdownMenuTrigger
										render={
											<Button
												aria-label={otherWays}
												disabled={!canSend}
												size='icon-sm'
												variant='default'
											/>
										}
									/>
								}
							>
								<ProductIcon name='chevron-down' />
							</TooltipTrigger>
							<TooltipContent>{otherWays}</TooltipContent>
						</Tooltip>
						<DropdownMenuContent align='end' side='top'>
							{others.map((mode) => (
								<DropdownMenuItem key={mode} onClick={() => onSend(mode)}>
									<ProductIcon name={MODES[mode].icon} size='menu-leading' />
									{intl.formatMessage(MODES[mode].label)}
									{mode === other && otherWayKeys !== null ? (
										<DropdownMenuShortcut>{otherWayKeys}</DropdownMenuShortcut>
									) : null}
								</DropdownMenuItem>
							))}
						</DropdownMenuContent>
					</DropdownMenu>
				)}
			</div>
			{stop}
		</div>
	);
}
