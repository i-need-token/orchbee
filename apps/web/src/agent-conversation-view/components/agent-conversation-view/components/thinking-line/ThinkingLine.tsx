import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import {
	CONVERSATION_LIMITS,
	textAtHand,
	type ThinkingRow,
	withoutDirectionControls,
} from '../../../../../agent-conversation-policy';
import { firstLine } from '../../utils/conversation-format';
import { FoldedText } from '../folded-text/FoldedText';
import styles from './ThinkingLine.module.css';

interface ThinkingLineProps {
	readonly row: ThinkingRow;
}

/**
 * A part of the Agent's thinking where it happened, in gray, folded past its first lines; one the
 * Agent kept only a heading of is that heading in a line, with nothing more to open.
 */
export function ThinkingLine({ row }: ThinkingLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { text } = row.thinking;
	if (text === null) return null;
	return (
		<div className={styles['root']}>
			<span className={styles['icon']}>
				<ProductIcon name='thinking' size='menu-leading' />
			</span>
			<div className={styles['body']}>
				{row.thinking.heading ? (
					<p className={styles['heading']}>
						{intl.formatMessage(agentConversationMessages.thinkingHeading, {
							heading: withoutDirectionControls(firstLine(textAtHand(text))),
						})}
					</p>
				) : (
					<FoldedText lines={CONVERSATION_LIMITS.messageLines} part='all' row={row} text={text} />
				)}
			</div>
		</div>
	);
}
