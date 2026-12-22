import {
	agentConversationMessages,
	agentConversationPageMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import type { ReactNode } from 'react';

import {
	withoutDirectionControls,
	type ChangedFile,
	type RewindLoss,
} from '../../../../../../../../../agent-conversation-policy';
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
/** The most files that show by their names. */
const NAMED = 6;

/** What becomes of a file that is not only changed back; null for one that is. */
function fate({ created, deleted }: ChangedFile): 'deleted' | 'restored' | null {
	if (created === deleted) return null;
	return created ? 'deleted' : 'restored';
}

/**
 * Asks before the conversation goes back to a message after which the Agent changed files: it
 * changes them back at once, and no one can undo that. Where the conversation tells which files
 * those are, it names them.
 */
export function PageRewind({ agent, busy, loss, message, onAnswer }: PageRewindProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { files, ranCommands } = loss;
	const text = withoutDirectionControls(message);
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
				{text}
			</p>
			<p className={styles['said']}>
				{files.length === 0
					? intl.formatMessage(messages.rewindSomeFiles, { agent })
					: intl.formatMessage(messages.rewindFiles)}
			</p>
			{files.length === 0 ? null : (
				<ul className={styles['files']}>
					{files.slice(0, NAMED).map((file) => {
						const becomes = fate(file);
						return (
							<li key={file.path} className={styles['file']}>
								<span className={styles['path']}>
									<span className={styles['directory']}>{file.place.directory}</span>
									{file.place.name}
								</span>
								{becomes === null ? null : (
									<span className={styles['fate']}>
										{intl.formatMessage(
											becomes === 'deleted' ? messages.rewindDeletes : messages.rewindRestores,
										)}
									</span>
								)}
							</li>
						);
					})}
					{files.length > NAMED ? (
						<li className={styles['fate']}>
							{intl.formatMessage(agentConversationMessages.detailsMoreFiles, {
								count: files.length - NAMED,
							})}
						</li>
					) : null}
				</ul>
			)}
			{ranCommands ? (
				<p className={styles['said']}>{intl.formatMessage(messages.rewindCommands, { agent })}</p>
			) : null}
		</PageQuestion>
	);
}
