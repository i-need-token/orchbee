import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import { memo, useId, type ReactNode } from 'react';

import {
	takesShellCommand,
	type QueuedMessage,
} from '../../../../../../../../../agent-conversation-model';
import type { ConversationClock } from '../../../../../../../../ConversationClock';
import { SendingNote } from '../../../../../sending-note/SendingNote';
import { firstLine } from '../../../../../../utils/conversation-format';
import styles from './QueueList.module.css';

/** What a queued message waits on after the person acted on it. */
export type QueueWork = 'removing' | 'sending' | 'taking';

/** What can be done with queued messages; each where the Agent takes it. */
interface QueueActions {
	readonly edit: ((message: QueuedMessage) => void) | null;
	readonly remove: ((message: QueuedMessage) => void) | null;
	readonly sendNow: ((message: QueuedMessage) => void) | null;
	readonly putBack: (message: QueuedMessage) => void;
}

interface QueueListProps {
	readonly messages: readonly QueuedMessage[];
	readonly open: boolean;
	/** Whether they wait for a command the person runs to end, and not for a turn. */
	readonly afterCommand: boolean;
	/** Whether the Agent runs commands for the person's own shell, which can wait among them. */
	readonly shellCommands: boolean;
	readonly onToggle: () => void;
	readonly work: ReadonlyMap<string, QueueWork>;
	/** Whether the input box holds text, which taking a message back to edit would replace. */
	readonly editBlocked: boolean;
	readonly actions: QueueActions;
	readonly clock: ConversationClock;
}

const copy = agentConversationComposerMessages;

const WORK = {
	removing: copy.queueRemoving,
	sending: copy.sending,
	taking: copy.queueTaking,
} as const;

/**
 * The messages that wait for the Agent, as a line that opens to them: each message's start, how it
 * reaches the Agent, and what the Agent lets the person do with it. A message just sent says so until
 * the Agent confirms it.
 */
export const QueueList = memo(function QueueList({
	actions,
	afterCommand,
	clock,
	editBlocked,
	messages,
	onToggle,
	open,
	shellCommands,
	work,
}: QueueListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const listId = useId();
	const edits = actions.edit !== null && messages.some(({ canEdit }) => canEdit);
	const last = afterCommand ? copy.deliveryAfterCommand : copy.deliveryAfterTurn;
	return (
		<section className={styles['root']}>
			<button
				aria-controls={open ? listId : undefined}
				aria-expanded={open}
				className={styles['summary']}
				type='button'
				onClick={onToggle}
			>
				{intl.formatMessage(copy.queueSummary, { count: messages.length })}
				<ProductIcon name={open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
			</button>
			{open ? (
				<>
					<ul
						aria-label={intl.formatMessage(copy.queueLabel)}
						className={styles['list']}
						id={listId}
					>
						{messages.map((message) => {
							const doing = work.get(message.id);
							let end: ReactNode = null;
							if (message.sending !== null) {
								end = (
									<SendingNote
										clock={clock}
										putBack={() => actions.putBack(message)}
										sentAt={message.sending.sentAt}
									/>
								);
							} else if (doing !== undefined) {
								end = (
									<span className={styles['work']} role='status'>
										{intl.formatMessage(WORK[doing])}
									</span>
								);
							} else {
								const { edit, remove, sendNow } = actions;
								end = (
									<span className={styles['actions']}>
										{edit !== null && message.canEdit ? (
											<Button
												disabled={editBlocked}
												size='xs'
												variant='ghost'
												onClick={() => edit(message)}
											>
												{intl.formatMessage(copy.queueEdit)}
											</Button>
										) : null}
										{remove !== null && message.canRemove ? (
											<Button size='xs' variant='ghost' onClick={() => remove(message)}>
												{intl.formatMessage(copy.queueRemove)}
											</Button>
										) : null}
										{sendNow !== null && message.canSendNow ? (
											<Button size='xs' variant='ghost' onClick={() => sendNow(message)}>
												{intl.formatMessage(copy.queueSendNow)}
											</Button>
										) : null}
									</span>
								);
							}
							return (
								<li key={message.id} className={styles['message']}>
									<span
										className={styles['text']}
										data-code={shellCommands && takesShellCommand(message.text) ? '' : undefined}
										dir='auto'
									>
										{firstLine(message.text)}
									</span>
									<span className={styles['delivery']}>
										{intl.formatMessage(
											message.delivery === 'after-turn' ? last : copy.deliveryIntoTurn,
										)}
									</span>
									{end}
								</li>
							);
						})}
					</ul>
					{edits && editBlocked ? (
						<p className={styles['note']}>{intl.formatMessage(copy.queueEditBlocked)}</p>
					) : null}
				</>
			) : null}
		</section>
	);
});
