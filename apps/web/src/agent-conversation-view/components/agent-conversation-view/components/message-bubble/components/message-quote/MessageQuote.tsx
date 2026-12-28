import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import {
	CONVERSATION_LIMITS,
	type ConversationRow,
} from '../../../../../../../agent-conversation-policy';
import { useConversationView } from '../../../../contexts/conversation-view-context';
import { firstLines, lineCount } from '../../../../utils/conversation-format';
import { LinkedText } from '../../../linked-text/LinkedText';
import styles from './MessageQuote.module.css';

interface MessageQuoteProps {
	readonly row: ConversationRow;
	readonly text: string;
	/** The part of the row under which it shows in full. */
	readonly part: string;
}

/**
 * A text a person's message quotes, apart from their words and folded to its first lines until
 * someone shows all of it: one of many lines, or one long enough to wrap to as many.
 */
export function MessageQuote({ part, row, text }: MessageQuoteProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { togglePart } = useConversationView();
	const lines = lineCount(text);
	const manyLines = lines > CONVERSATION_LIMITS.quoteLines;
	const foldable = manyLines || text.length > CONVERSATION_LIMITS.quoteCharacters;
	const all = !foldable || row.parts.has(part);
	let toggle = intl.formatMessage(agentConversationMessages.showLess);
	if (!all) {
		toggle = manyLines
			? intl.formatMessage(agentConversationMessages.showAll, { count: lines })
			: intl.formatMessage(agentConversationMessages.detailsShowValue, { count: text.length });
	}
	return (
		<blockquote className={styles['root']}>
			<p className={styles['text']} data-folded={all ? undefined : ''} dir='auto'>
				<LinkedText text={all ? text : firstLines(text, CONVERSATION_LIMITS.quoteLines)} />
			</p>
			{foldable ? (
				<button
					className={styles['toggle']}
					type='button'
					onClick={() => togglePart(row, part, !all)}
				>
					{toggle}
				</button>
			) : null}
		</blockquote>
	);
}
