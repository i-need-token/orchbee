import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import {
	withoutDirectionControls,
	type RewindLoss,
} from '../../../../../../../../../agent-conversation-policy';
import { RewindDetails } from '../../../../../rewind-details/RewindDetails';
import { PageQuestion } from '../page-question/PageQuestion';
import styles from './PageRewind.module.css';

interface PageRewindProps {
	/** The Agent's name, as the product writes it. */
	readonly agent: string;
	/** The message the conversation goes back to, as the page shows it. */
	readonly message: string;
	readonly loss: RewindLoss;
	/** Whether something is on its way to the Agent already. */
	readonly busy: boolean;
	readonly onAnswer: (goesBack: boolean) => void;
}

const messages = agentConversationPageMessages;

/**
 * Asks before the conversation goes back to a message after which the Agent changed files: it
 * changes them back at once, and no one can undo that. Where the conversation tells which files
 * those are, it names them.
 */
export function PageRewind({ agent, busy, loss, message, onAnswer }: PageRewindProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<PageQuestion
			busy={busy}
			destructive
			id={message}
			no={intl.formatMessage(messages.askCancel)}
			question={intl.formatMessage(messages.rewindQuestion)}
			yes={intl.formatMessage(messages.goBackHere)}
			onAnswer={onAnswer}
		>
			<p className={styles['message']} dir='auto'>
				{withoutDirectionControls(message)}
			</p>
			<RewindDetails
				agent={agent}
				loss={loss}
				unnamed={intl.formatMessage(messages.rewindSomeFiles, { agent })}
			/>
		</PageQuestion>
	);
}
