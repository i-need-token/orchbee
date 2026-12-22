import {
	agentConversationMessages,
	agentConversationPageMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ChangedFile, RewindLoss } from '../../../../../agent-conversation-policy';
import styles from './RewindDetails.module.css';

interface RewindDetailsProps {
	/** The Agent's name, as the product writes it. */
	readonly agent: string;
	readonly loss: RewindLoss;
	/** What goes, where the conversation names no file that changes back. */
	readonly unnamed: string;
}

const messages = agentConversationPageMessages;
/** The most files that show by their names. */
const NAMED = 6;

/** What becomes of a file that is not only changed back; null for one that is. */
function fate({ created, deleted }: ChangedFile): 'deleted' | 'restored' | null {
	if (created === deleted) return null;
	return created ? 'deleted' : 'restored';
}

/** What goes where the conversation goes back to a message: what came after it, and changes to files. */
export function RewindDetails({
	agent,
	loss: { files, pastFork, ranCommands },
	unnamed,
}: RewindDetailsProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (pastFork) {
		return (
			<>
				<p className={styles['said']}>{intl.formatMessage(messages.rewindAlone)}</p>
				{files.length === 0 && !ranCommands ? null : (
					<p className={styles['said']}>{intl.formatMessage(messages.rewindPastFork)}</p>
				)}
			</>
		);
	}
	return (
		<>
			<p className={styles['said']}>
				{files.length === 0 ? unnamed : intl.formatMessage(messages.rewindFiles)}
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
		</>
	);
}
