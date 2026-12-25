import { agentConversationMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { FoldRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { formatDuration } from '../../utils/conversation-format';
import { ProcessLine } from '../process-line/ProcessLine';
import { ResumeButton } from '../resume-button/ResumeButton';
import { StepSummary } from '../step-summary/StepSummary';
import { WorkingLine } from '../working-line/WorkingLine';
import styles from './FoldLine.module.css';

interface FoldLineProps {
	readonly row: FoldRow;
	/** Whether it is the copy kept at the top while its process scrolls under it. */
	readonly sticky: boolean;
}

/** How a turn that ended otherwise than with an answer says so, after the rest of its fold line. */
const ENDINGS = {
	failed: agentConversationMessages.foldFailed,
	interrupted: agentConversationMessages.foldInterrupted,
	truncated: agentConversationMessages.foldTruncated,
} as const satisfies Record<NonNullable<FoldRow['summary']['ending']>, unknown>;

/**
 * What the fold did: how long the turn worked, or what the steps it folds did, or that it worked. Null
 * where the line folds nothing and only says how a turn ended that nobody knows the duration of.
 */
function foldWords(intl: IntlShape, { summary }: FoldRow): ReactNode {
	if (summary.durationMs !== null) {
		return intl.formatMessage(agentConversationMessages.foldWorked, {
			duration: (
				<span key='duration' className={styles['detail']}>
					{formatDuration(intl, summary.durationMs)}
				</span>
			),
		});
	}
	if (!summary.expandable && summary.ending !== null) return null;
	if (summary.counts.length > 0 || summary.otherSteps > 0) return <StepSummary counts={summary} />;
	return intl.formatMessage(agentConversationMessages.foldWorkedUntimed);
}

/**
 * The line a part of a turn's process folds into: on the turn's first, how long it worked, which the
 * line that counted the time while the turn went on becomes in its place; on the others, what the
 * steps did. The turn's last says how it ended where that was out of the ordinary, and offers to have
 * the Agent go on where the conversation breaks off there. It opens the process in place, and links to
 * a text in it far longer than the answer.
 */
export function FoldLine({ row, sticky }: FoldLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { actions, foldFromTop, reveal, toggle } = useConversationView();
	const { summary } = row;
	if (summary.working !== null) return <WorkingLine since={summary.working.since} />;
	const notes: ReactNode[] = [];
	if (summary.ending !== null) {
		notes.push(
			<span key='ending' className={styles['ending']} data-ending={summary.ending}>
				{intl.formatMessage(ENDINGS[summary.ending])}
			</span>,
		);
	}
	if (summary.noAnswer) {
		notes.push(
			<span key='no-answer' className={styles['note']}>
				{intl.formatMessage(agentConversationMessages.foldNoAnswer)}
			</span>,
		);
	}
	const { longerExplanation } = summary;
	const scope = row.turn ?? row.key;
	const words = foldWords(intl, row);
	let line: ReactNode = null;
	if (summary.expandable) {
		line = (
			<ProcessLine
				open={row.open}
				words={words}
				onOpenChange={(open) => (sticky ? foldFromTop(row) : toggle(row, open))}
			/>
		);
	} else if (words !== null) line = <ProcessLine open={null} words={words} />;
	return (
		<div className={styles['root']} data-sticky={sticky ? '' : undefined}>
			{line}
			{notes}
			{row.resume === null || sticky || actions.send === undefined ? null : (
				<ResumeButton resume={row.resume} />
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
