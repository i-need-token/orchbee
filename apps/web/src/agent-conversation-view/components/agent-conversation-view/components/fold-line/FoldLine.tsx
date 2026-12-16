import { agentConversationMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { FoldCount, FoldRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { formatDuration } from '../../utils/conversation-format';
import styles from './FoldLine.module.css';

interface FoldLineProps {
	readonly row: FoldRow;
	/** Whether it is the copy kept at the top while its process scrolls under it. */
	readonly sticky: boolean;
}

/** How a turn that ended otherwise than with an answer says so, first on its fold line. */
const ENDINGS = {
	failed: agentConversationMessages.foldFailed,
	interrupted: agentConversationMessages.foldInterrupted,
	truncated: agentConversationMessages.foldTruncated,
} as const satisfies Record<NonNullable<FoldRow['summary']['ending']>, unknown>;

function countText(intl: IntlShape, { category, count, failed }: FoldCount): string {
	const descriptor = {
		change: agentConversationMessages.foldChanged,
		read: agentConversationMessages.foldRead,
		run: agentConversationMessages.foldRan,
		search: agentConversationMessages.foldSearched,
		subagent: agentConversationMessages.foldSubagents,
		web: agentConversationMessages.foldWeb,
	}[category];
	const text = intl.formatMessage(descriptor, { count });
	return failed > 0
		? intl.formatMessage(agentConversationMessages.failedCount, { count: failed, text })
		: text;
}

/**
 * The line a part of a turn's process folds into: how the turn ended where that was out of the
 * ordinary, how long it took and what the Agent did, counted by kind. It opens the process in place,
 * and links to a text in it far longer than the answer.
 */
export function FoldLine({ row, sticky }: FoldLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { foldFromTop, reveal, toggle } = useConversationView();
	const { summary } = row;
	const parts: string[] = [];
	if (summary.durationMs !== null) {
		parts.push(
			intl.formatMessage(agentConversationMessages.foldDuration, {
				duration: formatDuration(intl, summary.durationMs),
			}),
		);
	}
	for (const count of summary.counts) parts.push(countText(intl, count));
	if (summary.otherSteps > 0) {
		parts.push(
			intl.formatMessage(agentConversationMessages.foldOther, { count: summary.otherSteps }),
		);
	}
	if (summary.noAnswer) parts.push(intl.formatMessage(agentConversationMessages.foldNoAnswer));
	const ending = summary.ending === null ? null : ENDINGS[summary.ending];
	const text = (
		<span className={styles['text']}>
			{ending === null ? null : (
				<span className={styles['ending']} data-ending={summary.ending}>
					{intl.formatMessage(ending)}
				</span>
			)}
			{ending !== null && parts.length > 0 ? ' · ' : null}
			{parts.join(' · ')}
		</span>
	);
	const { longerExplanation } = summary;
	const scope = row.turn ?? row.key;
	return (
		<div className={styles['root']} data-sticky={sticky ? '' : undefined}>
			{summary.expandable ? (
				<button
					aria-expanded={row.open}
					className={styles['toggle']}
					type='button'
					onClick={() => (sticky ? foldFromTop(row) : toggle(row, !row.open))}
				>
					{text}
					<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
				</button>
			) : (
				<span className={styles['static']}>{text}</span>
			)}
			{longerExplanation !== null && !row.open ? (
				<a
					className={styles['link']}
					role='link'
					tabIndex={0}
					onClick={() => reveal(scope, [row.key], longerExplanation)}
					onKeyDown={(event) => {
						if (event.key === 'Enter') reveal(scope, [row.key], longerExplanation);
					}}
				>
					{intl.formatMessage(agentConversationMessages.longerExplanation)}
				</a>
			) : null}
			{sticky ? (
				<span className={styles['collapse']}>
					<Button size='xs' variant='ghost' onClick={() => foldFromTop(row)}>
						{intl.formatMessage(agentConversationMessages.collapse)}
					</Button>
				</span>
			) : null}
		</div>
	);
}
