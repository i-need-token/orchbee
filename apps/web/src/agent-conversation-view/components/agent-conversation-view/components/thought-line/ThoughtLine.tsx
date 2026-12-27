import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { CONVERSATION_LIMITS, type ThoughtRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { formatDuration } from '../../utils/conversation-format';
import { FoldedText } from '../folded-text/FoldedText';
import { ProcessLine } from '../process-line/ProcessLine';
import styles from './ThoughtLine.module.css';

interface ThoughtLineProps {
	readonly row: ThoughtRow;
}

/**
 * Above the answer of a turn that only thought, a line of the process that says how long it thought
 * and opens to the thinking, quiet under it.
 */
export function ThoughtLine({ row }: ThoughtLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const words =
		row.durationMs === null
			? intl.formatMessage(agentConversationMessages.thoughtUntimed)
			: intl.formatMessage(agentConversationMessages.thought, {
					duration: formatDuration(intl, row.durationMs),
				});
	return (
		<div className={styles['root']}>
			<ProcessLine
				icon={<ProductIcon name='thinking' />}
				open={row.open}
				words={words}
				onOpenChange={(open) => toggle(row, open)}
			/>
			{row.open ? (
				<div className={styles['text']}>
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
