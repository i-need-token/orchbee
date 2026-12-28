import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { ProductIcon } from '../product-icon/ProductIcon';
import { ChangedFiles, type DesktopChangedFile } from './components/changed-files/ChangedFiles';
import { CommandRequest } from './components/command-request/CommandRequest';
import styles from './DesktopConversation.module.css';

/** A paragraph of an answer: plain words, or words and links in turn. */
type DesktopAnswerParagraph = string | readonly (string | { readonly link: string })[];

/** What a conversation holds, in its order: what the person `said`; how many seconds the Agent `worked`,
 * which is all that is left of its steps; what it `answered`, a paragraph each; a command it `ran`, by what
 * it was for; and the files a turn `changed`, by how many lines, with how many `more` it leaves out. */
export type DesktopConversationEntry =
	| { readonly said: string }
	| { readonly worked: number }
	| { readonly answered: readonly DesktopAnswerParagraph[] }
	| { readonly ran: string }
	| {
			readonly changed: readonly DesktopChangedFile[];
			readonly more?: number;
			readonly added: number;
			readonly removed: number;
	  };

/**
 * An Agent's conversation as the desktop application shows it in a Panel in place of the terminal: its
 * `entries`, the last of them in sight, and in the box under them the command the Agent asks to run
 * (`asks`). What the two say is in the language it was written in; the rest are the product's words.
 */
export function DesktopConversation({
	entries,
	asks,
}: {
	entries: readonly DesktopConversationEntry[];
	asks: string;
}): ReactElement {
	return (
		<div className={styles['conversation']}>
			<div className={styles['list']}>
				{entries.map((entry) => (
					<Entry entry={entry} key={JSON.stringify(entry)} />
				))}
			</div>
			<div className={styles['dock']}>
				<CommandRequest command={asks} />
			</div>
		</div>
	);
}

function Entry({ entry }: { entry: DesktopConversationEntry }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	if ('said' in entry) {
		return (
			<div className={styles['said']}>
				<span className={styles['bubble']}>{entry.said}</span>
			</div>
		);
	}
	if ('worked' in entry) {
		return (
			<div className={styles['line']}>
				{t(agentConversationMessages.foldWorked, {
					duration:
						entry.worked < 60
							? t(agentConversationMessages.durationSeconds, { seconds: entry.worked })
							: t(agentConversationMessages.durationMinutes, {
									minutes: Math.floor(entry.worked / 60),
									seconds: entry.worked % 60,
								}),
				})}
				<ProductIcon name='chevron-right' size='disclosure' />
			</div>
		);
	}
	if ('ran' in entry) {
		return (
			<div className={styles['line']}>
				<span className={styles['sign']}>
					<ProductIcon name='terminal' />
				</span>
				<span className={styles['subject']}>{entry.ran}</span>
			</div>
		);
	}
	if ('changed' in entry) {
		return (
			<div className={styles['changes']}>
				<ChangedFiles
					files={entry.changed}
					more={entry.more}
					added={entry.added}
					removed={entry.removed}
				/>
			</div>
		);
	}
	return (
		<div className={styles['answer']}>
			{entry.answered.map((paragraph) => (
				<p key={JSON.stringify(paragraph)}>
					{typeof paragraph === 'string'
						? paragraph
						: paragraph.map((part) =>
								typeof part === 'string' ? (
									part
								) : (
									<span className={styles['link']} key={part.link}>
										{part.link}
									</span>
								),
							)}
				</p>
			))}
		</div>
	);
}
