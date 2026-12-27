import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationError } from '../../../../../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	type RetriesRow,
	textAtHand,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { FoldedText } from '../folded-text/FoldedText';
import { ProcessLine } from '../process-line/ProcessLine';
import styles from './RetriesLine.module.css';

interface RetriesLineProps {
	readonly row: RetriesRow;
}

/** The errors without those that only say again what one before them said. */
function distinct(errors: readonly ConversationError[]): readonly ConversationError[] {
	const said = new Map<string, ConversationError>();
	for (const error of errors) {
		const words = textAtHand(error.text);
		if (!said.has(words)) said.set(words, error);
	}
	return [...said.values()];
}

/**
 * Requests that failed until one went through, in one quiet line of the process, as nothing came of
 * them; it opens to what the Agent said of them.
 */
export function RetriesLine({ row }: RetriesLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	return (
		<div className={styles['root']}>
			<ProcessLine
				icon={<ProductIcon name='refresh' />}
				open={row.open}
				words={intl.formatMessage(agentConversationMessages.retriesRecovered, {
					count: row.errors.length,
				})}
				onOpenChange={(open) => toggle(row, open)}
			/>
			{row.open ? (
				<div className={styles['words']}>
					{distinct(row.errors).map((error) => (
						<FoldedText
							key={error.id}
							lines={CONVERSATION_LIMITS.messageLines}
							part={error.id}
							row={row}
							text={error.text}
						/>
					))}
				</div>
			) : null}
		</div>
	);
}
