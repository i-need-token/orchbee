import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useId, type ReactNode } from 'react';

import styles from './LastShown.module.css';

interface LastShownProps {
	/** The Agent's name, as the product writes it. */
	readonly agent: string;
	readonly rows: readonly string[];
}

/** The rows as text, without the empty ones before and after what they say. */
function wordsOf(rows: readonly string[]): string {
	return rows
		.map((row) => row.trimEnd())
		.join('\n')
		.replace(/^\n+|\n+$/gu, '');
}

/** What an Agent showed as it stopped before it took the first message, which tells why it did. */
export function LastShown({ agent, rows }: LastShownProps): ReactNode {
	const intl = useOrchbeeIntl();
	const titleId = useId();
	const words = wordsOf(rows);
	if (words === '') return null;
	return (
		<section aria-labelledby={titleId} className={styles['column']}>
			<h3 className={styles['title']} id={titleId}>
				{intl.formatMessage(agentConversationComposerMessages.startLastShown, { agent })}
			</h3>
			<pre className={styles['words']} dir='ltr' tabIndex={0}>
				{words}
			</pre>
		</section>
	);
}
