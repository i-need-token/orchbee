import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { memo, useId, type ReactNode } from 'react';

import {
	ownWords,
	takesShellCommand,
	type QueuedMessage,
} from '../../../../../../../../../agent-conversation-model';
import type { ConversationClock } from '../../../../../../../../ConversationClock';
import { SendingNote } from '../../../../../sending-note/SendingNote';
import { firstLine } from '../../../../../../utils/conversation-format';
import { DockLine } from '../../../dock-line/DockLine';
import { LineAction } from '../../../line-action/LineAction';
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
 * The messages that wait for the Agent: one in a line, several in one that opens to them. Each has its
 * start, how it reaches the Agent, and what the Agent lets the person do with it. A message just sent
 * says so until the Agent confirms it.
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
	const last = afterCommand ? copy.deliveryAfterCommand : copy.deliveryAfterTurn;
	const line = (message: QueuedMessage): ReactNode => {
		const doing = work.get(message.id);
		const { edit, remove, sendNow } = actions;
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
				<span className={styles['state']} role='status'>
					{intl.formatMessage(WORK[doing])}
				</span>
			);
		} else {
			end = (
				<>
					<span className={styles['state']}>
						{intl.formatMessage(message.delivery === 'after-turn' ? last : copy.deliveryIntoTurn)}
					</span>
					{edit !== null && message.canEdit ? (
						<LineAction
							held={editBlocked ? intl.formatMessage(copy.queueEditBlocked) : null}
							icon='edit'
							label={intl.formatMessage(copy.queueEdit)}
							onClick={() => edit(message)}
						/>
					) : null}
					{sendNow !== null && message.canSendNow ? (
						<LineAction
							icon='arrow-up'
							label={intl.formatMessage(copy.queueSendNow)}
							onClick={() => sendNow(message)}
						/>
					) : null}
					{remove !== null && message.canRemove ? (
						<LineAction
							icon='trash'
							label={intl.formatMessage(copy.queueRemove)}
							onClick={() => remove(message)}
						/>
					) : null}
				</>
			);
		}
		return (
			<DockLine
				actions={end}
				icon={<ProductIcon name={message.delivery === 'after-turn' ? 'history' : 'arrow-up'} />}
			>
				<span
					className={styles['text']}
					data-code={shellCommands && takesShellCommand(message.text) ? '' : undefined}
					dir='auto'
				>
					{firstLine(ownWords(message.text))}
				</span>
			</DockLine>
		);
	};
	const [only] = messages;
	if (messages.length === 1 && only !== undefined) {
		return <section aria-label={intl.formatMessage(copy.queueLabel)}>{line(only)}</section>;
	}
	return (
		<section>
			<DockLine icon={<ProductIcon name='history' />} toggle={{ controls: listId, onToggle, open }}>
				{intl.formatMessage(copy.queueSummary, { count: messages.length })}
			</DockLine>
			{open ? (
				<ul aria-label={intl.formatMessage(copy.queueLabel)} className={styles['list']} id={listId}>
					{messages.map((message) => (
						<li key={message.id}>{line(message)}</li>
					))}
				</ul>
			) : null}
		</section>
	);
});
