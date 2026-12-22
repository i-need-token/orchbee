import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ConversationText } from '../../../../../agent-conversation-model';
import type { ConversationRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useConversationText } from '../../hooks/useConversationText';
import { firstLines, lineCount } from '../../utils/conversation-format';
import { LinkedText } from '../linked-text/LinkedText';
import styles from './FoldedText.module.css';

interface FoldedTextProps {
	readonly row: ConversationRow;
	readonly text: ConversationText;
	/** The lines it shows until someone shows all of it. */
	readonly lines: number;
	/** The part of the row under which it shows in full. */
	readonly part: string;
}

/**
 * Text as it was written, wrapped, with its web addresses as links, folded to its first lines until
 * someone shows all of it.
 */
export function FoldedText({ lines: limit, part, row, text }: FoldedTextProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { ports, togglePart } = useConversationView();
	const content = useConversationText(text);
	// Blank lines it ends with would show as space under it, as text is shown as written.
	const whole = content?.kind === 'read' ? content.text.trimEnd() : null;
	if (whole === null) {
		return (
			<p className={styles['status']}>
				{intl.formatMessage(
					content?.kind === 'unreadable'
						? agentConversationMessages.unreadable
						: agentConversationMessages.reading,
				)}
			</p>
		);
	}
	const lines = lineCount(whole);
	const foldable = lines > limit;
	const all = row.parts.has(part);
	return (
		<div className={styles['root']}>
			<p className={styles['text']} dir='auto'>
				<LinkedText
					openLink={ports.openLink}
					text={foldable && !all ? firstLines(whole, limit) : whole}
				/>
			</p>
			{foldable ? (
				<button
					className={styles['toggle']}
					type='button'
					onClick={() => togglePart(row, part, !all)}
				>
					{intl.formatMessage(
						all ? agentConversationMessages.showLess : agentConversationMessages.showAll,
						{ count: lines },
					)}
				</button>
			) : null}
		</div>
	);
}
