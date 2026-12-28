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
import { memo, type ReactNode } from 'react';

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
	readonly icon: ReactNode;
	readonly keys: string | null;
	readonly label: string;
	readonly onClick: () => void;
	readonly variant: 'default' | 'secondary';
}): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						disabled={disabled}
						size='icon-sm'
						type='button'
						variant={variant}
						onClick={onClick}
					/>
				}
			>
				{icon}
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
 * empty box stops it. A busy Agent's filled box sends its default way, which the button's tooltip
 * names, with a menu of every way it takes a message beside it and stopping after them. A stop the
 * Agent has not answered turns in the stop button's place. One that waits for the person's own command
 * takes a message only after that, and leaving off to wait stops nothing, so the button only takes no
 * second click until the Agent has answered.
 */
export const SendControls = memo(function SendControls({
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
	const otherWays = intl.formatMessage(messages.otherWays);
	let stop: ReactNode = null;
	if (busy && stopping && !awaitsCommand) {
		stop = (
			<span role='status'>
				<Button
					disabled
					aria-label={intl.formatMessage(messages.stopping)}
					size='icon-sm'
					type='button'
					variant='secondary'
				>
					<BusyIcon />
				</Button>
			</span>
		);
	} else if (busy && canStop) {
		stop = (
			<IconAction
				disabled={stopping}
				icon={<ProductIcon name='stop' />}
				keys={stopKeys}
				label={intl.formatMessage(awaitsCommand ? messages.stopWaiting : messages.stop)}
				variant='secondary'
				onClick={onStop}
			/>
		);
	}
	if (busy && !filled && stop !== null) return <div className={styles['root']}>{stop}</div>;
	const ways = busy && filled ? modes : [];
	const [main] = ways;
	const other = otherSendWay(modes);
	const sends = filled && canSend;
	const wayLabel = (mode: ConversationSendMode): string =>
		intl.formatMessage(
			awaitsCommand && mode === 'after-turn' ? messages.sendAfterCommand : MODES[mode].label,
		);
	return (
		<div className={styles['root']}>
			<span className={styles['ways']}>
				<IconAction
					disabled={!sends}
					icon={<ProductIcon name='arrow-up' />}
					keys={null}
					label={main === undefined ? intl.formatMessage(messages.send) : wayLabel(main)}
					variant={sends ? 'default' : 'secondary'}
					onClick={() => onSend(main ?? null)}
				/>
				{ways.length < 2 ? null : (
					<DropdownMenu>
						<Tooltip>
							<TooltipTrigger
								render={
									<DropdownMenuTrigger
										render={
											<Button
												aria-label={otherWays}
												disabled={!sends}
												size='icon-sm'
												type='button'
												variant={sends ? 'default' : 'secondary'}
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
							{ways.map((mode) => {
								let keys: string | null = null;
								if (mode === main) keys = 'Enter';
								else if (mode === other) keys = otherWayKeys;
								return (
									<DropdownMenuItem key={mode} onClick={() => onSend(mode)}>
										<ProductIcon name={MODES[mode].icon} size='menu-leading' />
										{wayLabel(mode)}
										{keys === null ? null : <DropdownMenuShortcut>{keys}</DropdownMenuShortcut>}
									</DropdownMenuItem>
								);
							})}
						</DropdownMenuContent>
					</DropdownMenu>
				)}
			</span>
			{stop}
		</div>
	);
});
