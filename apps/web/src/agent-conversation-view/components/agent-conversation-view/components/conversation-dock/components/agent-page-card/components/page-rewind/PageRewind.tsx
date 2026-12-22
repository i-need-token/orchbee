import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import {
	withoutDirectionControls,
	type RewindLoss,
	type RewoundFiles,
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
	/** Takes how to go back, or null for not at all. */
	readonly onAnswer: (files: RewoundFiles | null) => void;
}

const messages = agentConversationPageMessages;

/**
 * Asks before the conversation goes back to a message after which the Agent changed files: it
 * changes them back at once, and no one can undo that. Where the conversation tells which files
 * those are, it names them, and the person may leave them as they are.
 */
export function PageRewind({ agent, busy, loss, message, onAnswer }: PageRewindProps): ReactNode {
	const intl = useOrchbeeIntl();
	const chooses = loss.files.length > 0 && !loss.pastFork;
	return (
		<PageQuestion
			busy={busy}
			destructive
			id={message}
			less={
				chooses
					? {
							label: intl.formatMessage(messages.goBackChatOnly),
							onPick: () => onAnswer('stay'),
						}
					: undefined
			}
			no={intl.formatMessage(messages.askCancel)}
			question={intl.formatMessage(messages.rewindQuestion)}
			yes={intl.formatMessage(chooses ? messages.goBackWithFiles : messages.goBackHere)}
			onAnswer={(yes) => onAnswer(yes ? 'change' : null)}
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
