import { memo, type ReactNode } from 'react';

import type { ConversationRow } from '../../../../../agent-conversation-policy';
import { ActivityLine } from '../activity-line/ActivityLine';
import { AskedQuestionsLine } from '../asked-questions-line/AskedQuestionsLine';
import { ChangesList } from '../changes-list/ChangesList';
import { DividerLine } from '../divider-line/DividerLine';
import { ErrorNotice } from '../error-notice/ErrorNotice';
import { FoldLine } from '../fold-line/FoldLine';
import { GroupLine } from '../group-line/GroupLine';
import { MessageBubble } from '../message-bubble/MessageBubble';
import { NoticeLine } from '../notice-line/NoticeLine';
import { PlanCard } from '../plan-card/PlanCard';
import { ReadingPlaceholder } from '../reading-placeholder/ReadingPlaceholder';
import { RequestRecordLine } from '../request-record-line/RequestRecordLine';
import { RetriesLine } from '../retries-line/RetriesLine';
import { SideAnswer } from '../side-answer/SideAnswer';
import { StepLine } from '../step-line/StepLine';
import { SubagentGroupLine } from '../subagent-group-line/SubagentGroupLine';
import { SubagentLine } from '../subagent-line/SubagentLine';
import { TextBlock } from '../text-block/TextBlock';
import { ThinkingLine } from '../thinking-line/ThinkingLine';
import { ThoughtLine } from '../thought-line/ThoughtLine';
import { UnrecognizedLine } from '../unrecognized-line/UnrecognizedLine';
import styles from './ConversationRowView.module.css';

interface ConversationRowViewProps {
	readonly row: ConversationRow;
	/** Whether it is the fold line kept at the top, drawn apart from the rows the list measures. */
	readonly sticky: boolean;
	/** Follows the drawn row's height; null for one the list does not measure. */
	readonly rowRef: ((element: HTMLElement | null) => (() => void) | undefined) | null;
	/** Whether someone just jumped to it, which makes it stand out a moment. */
	readonly flashed: boolean;
	/** Whether the conversation ends with it, so that what the person can do with it shows at once. */
	readonly last: boolean;
}

/** What a row at the turn's level comes right under, where that sets it closer than its kind would. */
function followed(row: ConversationRow): 'answer' | 'message' | 'writing' | undefined {
	if (row.kind === 'text' && row.followsMessage) return 'message';
	if (row.kind === 'changes' && row.followsAnswer) return 'answer';
	if (row.kind === 'activity' && row.activity.kind === 'writing') return 'writing';
	return undefined;
}

function rowContent(row: ConversationRow, sticky: boolean): ReactNode {
	switch (row.kind) {
		case 'activity':
			return <ActivityLine row={row} />;
		case 'asked':
			return <AskedQuestionsLine row={row} />;
		case 'changes':
			return <ChangesList row={row} />;
		case 'divider':
			return <DividerLine row={row} />;
		case 'error':
			return <ErrorNotice row={row} />;
		case 'fold':
			return <FoldLine row={row} sticky={sticky} />;
		case 'group':
			return <GroupLine row={row} />;
		case 'message':
			return <MessageBubble row={row} />;
		case 'notice':
		case 'trigger':
			return <NoticeLine row={row} />;
		case 'placeholder':
			return <ReadingPlaceholder row={row} />;
		case 'plan':
			return <PlanCard row={row} />;
		case 'request':
			return <RequestRecordLine row={row} />;
		case 'retries':
			return <RetriesLine row={row} />;
		case 'side-answer':
			return <SideAnswer row={row} />;
		case 'step':
			return <StepLine row={row} />;
		case 'subagent':
			return <SubagentLine row={row} />;
		case 'subagents':
			return <SubagentGroupLine row={row} />;
		case 'text':
			return <TextBlock row={row} />;
		case 'thinking':
			return <ThinkingLine row={row} />;
		case 'thought':
			return <ThoughtLine row={row} />;
		case 'unrecognized':
			return <UnrecognizedLine row={row} />;
	}
}

/**
 * One row of the conversation in its column, at the column's start but for the steps of an opened
 * group, which stand under its words, with the room around it that ranks it: the widest before a
 * turn, a little less before a question asked on the side, a clear one before the answer, and little
 * between the lines of a process, whether it is opened under its fold line or still under way at the
 * turn's level. Rows are kept objects, so a row draws again only when it changed. Each row of the
 * list is an item the keys move focus to.
 */
export const ConversationRowView = memo(function ConversationRowView({
	flashed,
	last,
	row,
	rowRef,
	sticky,
}: ConversationRowViewProps): ReactNode {
	return (
		<div
			ref={rowRef}
			className={styles['row']}
			data-aside={row.kind === 'message' && row.aside ? '' : undefined}
			data-continued={row.kind === 'text' && (row.piece?.start ?? 0) > 0 ? '' : undefined}
			data-depth={row.depth}
			data-flashed={flashed ? '' : undefined}
			data-follows={followed(row)}
			data-kind={row.kind}
			data-last={last ? '' : undefined}
			data-leads={row.kind === 'request' && row.leads ? '' : undefined}
			data-process={row.depth === 0 && row.fold !== null ? '' : undefined}
			data-row-key={sticky ? undefined : row.key}
			data-sticky={sticky ? '' : undefined}
			role={sticky ? undefined : 'listitem'}
			tabIndex={sticky ? undefined : -1}
		>
			<div className={styles['column']}>{rowContent(row, sticky)}</div>
		</div>
	);
});
