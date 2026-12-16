import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import { useState, useSyncExternalStore, type ReactNode } from 'react';

import { CONVERSATION_LIMITS } from '../../../../../agent-conversation-policy';
import type { ConversationActionResult } from '../../../../agent-conversation-view-ports';
import type { ConversationClock } from '../../../../ConversationClock';
import styles from './SendingNote.module.css';

interface SendingNoteProps {
	/** When the message was sent, in the clock's time. */
	readonly sentAt: number;
	readonly clock: ConversationClock;
	/** Takes the message back into the input box. */
	readonly putBack: () => void;
	/** Brings the Agent's terminal to the front; null where the Agent has none to bring. */
	readonly switchToTerminal: (() => Promise<ConversationActionResult>) | null;
}

const messages = agentConversationComposerMessages;

/**
 * What a message the Agent has not confirmed says under it: that it is being sent, then, once that
 * has gone on too long to be sure it arrived, so, with the ways to act on it. It is not put back by
 * itself, since it may have arrived after all, and sending it again would repeat it.
 */
export function SendingNote({
	clock,
	putBack,
	sentAt,
	switchToTerminal,
}: SendingNoteProps): ReactNode {
	const intl = useOrchbeeIntl();
	const now = useSyncExternalStore(clock.subscribe, clock.time);
	const [terminalFailed, setTerminalFailed] = useState(false);
	if (now - sentAt < CONVERSATION_LIMITS.unconfirmedMs) {
		return (
			<span className={styles['root']} role='status'>
				{intl.formatMessage(messages.sending)}
			</span>
		);
	}
	const toTerminal =
		switchToTerminal === null
			? null
			: () => {
					setTerminalFailed(false);
					switchToTerminal()
						.then((result) => setTerminalFailed(result.kind === 'failed'))
						.catch(() => setTerminalFailed(true));
				};
	return (
		<span className={styles['root']} data-unsure='' role='status'>
			<ProductIcon name='warning' size='disclosure' />
			{intl.formatMessage(messages.unsure)}
			<Button size='xs' variant='ghost' onClick={putBack}>
				{intl.formatMessage(messages.putBack)}
			</Button>
			{toTerminal === null ? null : (
				<Button size='xs' variant='ghost' onClick={toTerminal}>
					{intl.formatMessage(messages.switchToTerminal)}
				</Button>
			)}
			{terminalFailed ? (
				<span className={styles['failed']} role='alert'>
					{intl.formatMessage(messages.terminalFailed)}
				</span>
			) : null}
		</span>
	);
}
