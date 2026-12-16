import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { CONVERSATION_LIMITS, type ThoughtRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { formatDuration } from '../../utils/conversation-format';
import { FoldedText } from '../folded-text/FoldedText';
import styles from './ThoughtLine.module.css';

interface ThoughtLineProps {
	readonly row: ThoughtRow;
}

/** Above the answer of a turn that only thought, a line that says how long and opens to the thinking. */
export function ThoughtLine({ row }: ThoughtLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	return (
		<div className={styles['root']}>
			<button
				aria-expanded={row.open}
				className={styles['line']}
				type='button'
				onClick={() => toggle(row, !row.open)}
			>
				<ProductIcon name='thinking' size='menu-leading' />
				<span className={styles['text']}>
					{row.durationMs === null
						? intl.formatMessage(agentConversationMessages.thoughtUntimed)
						: intl.formatMessage(agentConversationMessages.thoughtFor, {
								duration: formatDuration(intl, row.durationMs),
							})}
				</span>
				<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
			</button>
			{row.open ? (
				<div className={styles['details']}>
					{row.thinking.map((thinking) =>
						thinking.text === null ? null : (
							<FoldedText
								key={thinking.id}
								lines={CONVERSATION_LIMITS.messageLines}
								part={`t:${thinking.id}`}
								row={row}
								text={thinking.text}
							/>
						),
					)}
				</div>
			) : null}
		</div>
	);
}
