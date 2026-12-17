import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import { CONVERSATION_LIMITS } from '../../../../../../../../../agent-conversation-policy';
import type { ConversationClock } from '../../../../../../../../ConversationClock';
import type { ComposerNote } from '../../types/composer-parts';
import styles from './ComposerNotes.module.css';

interface ComposerNotesProps {
	/** What did not work, until the person dismisses it. */
	readonly notes: readonly ComposerNote[];
	readonly onDismiss: (id: number) => void;
	/** When the person asked the Agent to stop, while it has not answered; null otherwise. */
	readonly stoppingSince: number | null;
	readonly clock: ConversationClock;
	readonly onStopAgain: () => void;
	/** Brings the Agent's terminal to the front; null where the Agent has none to bring. */
	readonly onTerminal: (() => void) | null;
	/** How many queued messages wait since the person stopped the Agent, which did not send them. */
	readonly stoppedQueue: number;
	/** Whether a message waits for its files to be read. */
	readonly waitingFiles: boolean;
	/**
	 * A list of the Agent's own that is open in its terminal though nothing here opened it, and what
	 * closes it; null for none.
	 */
	readonly openList: { readonly text: string; readonly close: (() => void) | null } | null;
}

const messages = agentConversationComposerMessages;

/** A stop the Agent has not answered in a while, with the ways on from there. */
function StopUnanswered({
	clock,
	onStopAgain,
	onTerminal,
	since,
}: {
	readonly clock: ConversationClock;
	readonly onStopAgain: () => void;
	readonly onTerminal: (() => void) | null;
	readonly since: number;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const now = useSyncExternalStore(clock.subscribe, clock.time);
	if (now - since < CONVERSATION_LIMITS.stopUnansweredMs) return null;
	return (
		<li className={styles['note']} data-tone='error' role='alert'>
			<ProductIcon name='warning' />
			<span className={styles['text']}>{intl.formatMessage(messages.stopNoResponse)}</span>
			<span className={styles['actions']}>
				<Button size='xs' variant='ghost' onClick={onStopAgain}>
					{intl.formatMessage(messages.tryAgain)}
				</Button>
				{onTerminal === null ? null : (
					<Button size='xs' variant='ghost' onClick={onTerminal}>
						{intl.formatMessage(messages.switchToTerminal)}
					</Button>
				)}
			</span>
		</li>
	);
}

/**
 * The lines just above the input box: what did not work, each until the person dismisses it, a stop
 * the Agent does not answer, the queued messages a stop kept from going, a message that waits for its
 * files, and a list of the Agent's own left open in its terminal.
 */
export function ComposerNotes({
	clock,
	notes,
	onDismiss,
	onStopAgain,
	onTerminal,
	openList,
	stoppedQueue,
	stoppingSince,
	waitingFiles,
}: ComposerNotesProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (
		notes.length === 0 &&
		openList === null &&
		stoppingSince === null &&
		stoppedQueue === 0 &&
		!waitingFiles
	) {
		return null;
	}
	const dismiss = intl.formatMessage(messages.dismiss);
	return (
		<ul className={styles['root']}>
			{stoppingSince === null ? null : (
				<StopUnanswered
					clock={clock}
					since={stoppingSince}
					onStopAgain={onStopAgain}
					onTerminal={onTerminal}
				/>
			)}
			{stoppedQueue === 0 ? null : (
				<li className={styles['note']} data-tone='info' role='status'>
					<ProductIcon name='info' />
					<span className={styles['text']}>
						{intl.formatMessage(messages.stoppedQueue, { count: stoppedQueue })}
					</span>
				</li>
			)}
			{waitingFiles ? (
				<li className={styles['note']} data-tone='info' role='status'>
					<ProductIcon name='info' />
					<span className={styles['text']}>{intl.formatMessage(messages.attachmentWaiting)}</span>
				</li>
			) : null}
			{openList === null ? null : (
				<li className={styles['note']} data-tone='info' role='status'>
					<ProductIcon name='info' />
					<span className={styles['text']}>{openList.text}</span>
					{openList.close === null ? null : (
						<span className={styles['actions']}>
							<Button size='xs' variant='ghost' onClick={openList.close}>
								{intl.formatMessage(messages.modelListClose)}
							</Button>
						</span>
					)}
				</li>
			)}
			{notes.map((note) => (
				<li
					key={note.id}
					className={styles['note']}
					data-tone={note.tone}
					role={note.tone === 'error' ? 'alert' : 'status'}
				>
					<ProductIcon name={note.tone === 'error' ? 'warning' : 'info'} />
					<span className={styles['text']}>{note.text}</span>
					<Tooltip>
						<TooltipTrigger
							render={
								<Button
									aria-label={dismiss}
									size='icon-xs'
									variant='ghost'
									onClick={() => onDismiss(note.id)}
								/>
							}
						>
							<ProductIcon name='close' />
						</TooltipTrigger>
						<TooltipContent>{dismiss}</TooltipContent>
					</Tooltip>
				</li>
			))}
		</ul>
	);
}
