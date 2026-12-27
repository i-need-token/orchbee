import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useId, type ReactNode } from 'react';

import type { ConversationStart } from '../../../../../../agent-conversation-view-ports';
import styles from './LastShown.module.css';

interface LastShownProps {
	/** The Agent's name, as the product writes it. */
	readonly agent: string;
	readonly shown: NonNullable<ConversationStart['lastShown']>;
	/** Shows the terminal in place of the conversation; undefined where nothing can. */
	readonly showTerminal: (() => void) | undefined;
	/** Whether the command that starts the Agent still runs in the terminal. */
	readonly starting: boolean;
}

const messages = agentConversationComposerMessages;

/** The rows as text, without the empty ones before and after what they say. */
function wordsOf(rows: readonly string[]): string {
	return rows
		.map((row) => row.trimEnd())
		.join('\n')
		.replace(/^\n+|\n+$/gu, '');
}

/**
 * What an Agent showed as it stopped before it took the first message, or the terminal in its place
 * where it never ran, which tells why. While the command that starts it still runs, the terminal may
 * wait for the person, as where that command asks something first, and only the terminal takes their
 * answer.
 */
export function LastShown({ agent, shown, showTerminal, starting }: LastShownProps): ReactNode {
	const intl = useOrchbeeIntl();
	const titleId = useId();
	const words = wordsOf(shown.rows);
	if (words === '') return null;
	let title = intl.formatMessage(messages.startTerminalShown);
	if (starting) title = intl.formatMessage(messages.startTerminalWaits, { agent });
	else if (shown.ran) title = intl.formatMessage(messages.startLastShown, { agent });
	return (
		<section aria-labelledby={titleId} className={styles['column']}>
			<div className={styles['head']}>
				<div role={starting ? 'status' : undefined}>
					<h3 className={styles['title']} id={titleId}>
						{title}
					</h3>
				</div>
				{starting && showTerminal !== undefined ? (
					<Button size='sm' variant='secondary' onClick={showTerminal}>
						{intl.formatMessage(messages.startToTerminal)}
					</Button>
				) : null}
			</div>
			<pre className={styles['words']} dir='ltr' tabIndex={0}>
				{words}
			</pre>
		</section>
	);
}
