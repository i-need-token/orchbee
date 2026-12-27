import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import {
	CONVERSATION_LIMITS,
	textAtHand,
	type ThinkingRow,
	withoutDirectionControls,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { firstLine, formatDuration } from '../../utils/conversation-format';
import { FoldedText } from '../folded-text/FoldedText';
import { ProcessLine } from '../process-line/ProcessLine';
import styles from './ThinkingLine.module.css';

interface ThinkingLineProps {
	readonly row: ThinkingRow;
}

/**
 * A part of the Agent's thinking where it happened, in a line that says how long it thought and
 * opens to the thinking, quiet under it and folded past its first lines; one the Agent kept only a
 * heading of opens to that heading.
 */
export function ThinkingLine({ row }: ThinkingLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const { durationMs, heading, text } = row.thinking;
	if (text === null) return null;
	const words =
		durationMs === null
			? intl.formatMessage(agentConversationMessages.thoughtUntimed)
			: intl.formatMessage(agentConversationMessages.thought, {
					duration: formatDuration(intl, durationMs),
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
					{heading ? (
						<p className={styles['heading']}>
							{withoutDirectionControls(firstLine(textAtHand(text)))}
						</p>
					) : (
						<FoldedText lines={CONVERSATION_LIMITS.messageLines} part='all' row={row} text={text} />
					)}
				</div>
			) : null}
		</div>
	);
}
