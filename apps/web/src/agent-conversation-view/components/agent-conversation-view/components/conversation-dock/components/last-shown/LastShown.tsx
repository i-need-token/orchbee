import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useId, type ReactNode } from 'react';

import type { ConversationStart } from '../../../../../../agent-conversation-view-ports';
import styles from './LastShown.module.css';

interface LastShownProps {
	/** The Agent's name, as the product writes it. */
	readonly agent: string;
	readonly shown: NonNullable<ConversationStart['lastShown']>;
}

/** The rows as text, without the empty ones before and after what they say. */
function wordsOf(rows: readonly string[]): string {
	return rows
		.map((row) => row.trimEnd())
		.join('\n')
		.replace(/^\n+|\n+$/gu, '');
}

/**
 * What an Agent showed as it stopped before it took the first message, or the terminal in its place
 * where it never ran, which tells why.
 */
export function LastShown({ agent, shown }: LastShownProps): ReactNode {
	const intl = useOrchbeeIntl();
	const titleId = useId();
	const words = wordsOf(shown.rows);
	if (words === '') return null;
	return (
		<section aria-labelledby={titleId} className={styles['column']}>
			<h3 className={styles['title']} id={titleId}>
				{shown.ran
					? intl.formatMessage(agentConversationComposerMessages.startLastShown, { agent })
					: intl.formatMessage(agentConversationComposerMessages.startTerminalShown)}
			</h3>
			<pre className={styles['words']} dir='ltr' tabIndex={0}>
				{words}
			</pre>
		</section>
	);
}
