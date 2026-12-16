import { memo, type ReactNode } from 'react';

import type { ConversationRow } from '../../../../../agent-conversation-policy';
import { ActivityLine } from '../activity-line/ActivityLine';
import { AskedQuestionsLine } from '../asked-questions-line/AskedQuestionsLine';
import { ChangesList } from '../changes-list/ChangesList';
import { DividerLine } from '../divider-line/DividerLine';
import { ErrorCard } from '../error-card/ErrorCard';
import { FoldLine } from '../fold-line/FoldLine';
import { GroupLine } from '../group-line/GroupLine';
import { MessageBubble } from '../message-bubble/MessageBubble';
import { NoticeLine } from '../notice-line/NoticeLine';
import { PlanCard } from '../plan-card/PlanCard';
import { ReadingPlaceholder } from '../reading-placeholder/ReadingPlaceholder';
import { RequestRecordLine } from '../request-record-line/RequestRecordLine';
import { StepLine } from '../step-line/StepLine';
import { SubagentCard } from '../subagent-card/SubagentCard';
import { SubagentGroupLine } from '../subagent-group-line/SubagentGroupLine';
import { TextBlock } from '../text-block/TextBlock';
import { ThinkingLine } from '../thinking-line/ThinkingLine';
import { ThinkingSwitch } from '../thinking-switch/ThinkingSwitch';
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
			return <ErrorCard row={row} />;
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
		case 'step':
			return <StepLine row={row} />;
		case 'subagent':
			return <SubagentCard row={row} />;
		case 'subagents':
			return <SubagentGroupLine row={row} />;
		case 'text':
			return <TextBlock row={row} />;
		case 'thinking':
			return <ThinkingLine row={row} />;
		case 'thinking-switch':
			return <ThinkingSwitch row={row} />;
		case 'thought':
			return <ThoughtLine row={row} />;
		case 'unrecognized':
			return <UnrecognizedLine row={row} />;
	}
}

/**
 * One row of the conversation in its column, indented a step for each level it is nested in so the
 * icons of a level line up, with the room before it that tells a new turn from a step of one. The
 * process of a turn under way stands at the turn's level, spaced as an opened process is.
 * Rows are kept objects, so a row draws again only when it changed. Each row of the list is an item
 * the keys move focus to.
 */
export const ConversationRowView = memo(function ConversationRowView({
	flashed,
	row,
	rowRef,
	sticky,
}: ConversationRowViewProps): ReactNode {
	return (
		<div
			ref={rowRef}
			className={styles['row']}
			data-depth={row.depth}
			data-flashed={flashed ? '' : undefined}
			data-kind={row.kind}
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
