import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import { CONVERSATION_LIMITS } from '../../../../../../../../../agent-conversation-policy';
import type { ConversationClock } from '../../../../../../../../ConversationClock';
import { DockLine } from '../../../dock-line/DockLine';
import { LineAction } from '../../../line-action/LineAction';
import type { ComposerNote } from '../../types/composer-parts';
import styles from './ComposerNotes.module.css';

interface ComposerNotesProps {
	/** The Agent's name, as a stop it does not answer names it. */
	readonly agent: string;
	/** What did not work, until the person dismisses it. */
	readonly notes: readonly ComposerNote[];
	readonly onDismiss: (id: number) => void;
	/** When the person asked the Agent to stop, while it has not answered; null otherwise. */
	readonly stoppingSince: number | null;
	readonly clock: ConversationClock;
	readonly onStopAgain: () => void;
	/** How many queued messages wait since the person stopped the Agent, which did not send them. */
	readonly stoppedQueue: number;
	/** Whether a message waits for its files to be read. */
	readonly waitingFiles: boolean;
}

const messages = agentConversationComposerMessages;

/** A stop the Agent has not answered in a while, with the way to ask again. */
function StopUnanswered({
	agent,
	clock,
	onStopAgain,
	since,
}: {
	readonly agent: string;
	readonly clock: ConversationClock;
	readonly onStopAgain: () => void;
	readonly since: number;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const now = useSyncExternalStore(clock.subscribe, clock.time);
	if (now - since < CONVERSATION_LIMITS.stopUnansweredMs) return null;
	return (
		<li role='alert'>
			<DockLine
				failed
				actions={
					<Button size='xs' variant='ghost' onClick={onStopAgain}>
						{intl.formatMessage(messages.tryAgain)}
					</Button>
				}
				icon={<ProductIcon name='warning' />}
			>
				{intl.formatMessage(messages.stopNoResponse, { agent })}
			</DockLine>
		</li>
	);
}

/**
 * The lines just above the input box: what did not work, each until the person dismisses it, a stop
 * the Agent does not answer, the queued messages a stop kept from going, and a message that waits for
 * its files.
 */
export function ComposerNotes({
	agent,
	clock,
	notes,
	onDismiss,
	onStopAgain,
	stoppedQueue,
	stoppingSince,
	waitingFiles,
}: ComposerNotesProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (notes.length === 0 && stoppingSince === null && stoppedQueue === 0 && !waitingFiles) {
		return null;
	}
	const dismiss = intl.formatMessage(messages.dismiss);
	return (
		<ul className={styles['root']}>
			{stoppingSince === null ? null : (
				<StopUnanswered
					agent={agent}
					clock={clock}
					since={stoppingSince}
					onStopAgain={onStopAgain}
				/>
			)}
			{stoppedQueue === 0 ? null : (
				<li role='status'>
					<DockLine icon={<ProductIcon name='info' />}>
						{intl.formatMessage(messages.stoppedQueue, { count: stoppedQueue })}
					</DockLine>
				</li>
			)}
			{waitingFiles ? (
				<li role='status'>
					<DockLine icon={<ProductIcon name='info' />}>
						{intl.formatMessage(messages.attachmentWaiting)}
					</DockLine>
				</li>
			) : null}
			{notes.map((note) => (
				<li key={note.id} role={note.tone === 'error' ? 'alert' : 'status'}>
					<DockLine
						actions={
							<>
								{note.action === null ? null : (
									<Button size='xs' variant='ghost' onClick={note.action.run}>
										{note.action.label}
									</Button>
								)}
								<LineAction icon='close' label={dismiss} onClick={() => onDismiss(note.id)} />
							</>
						}
						failed={note.tone === 'error'}
						icon={<ProductIcon name={note.tone === 'error' ? 'warning' : 'info'} />}
					>
						{note.text}
					</DockLine>
				</li>
			))}
		</ul>
	);
}
