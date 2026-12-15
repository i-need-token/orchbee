import { memo, type ReactNode } from 'react';

import type { ConversationRow } from '../../../../conversation-rows';
import { ChangesList } from '../changes-list/ChangesList';
import { DividerLine } from '../divider-line/DividerLine';
import { ErrorCard } from '../error-card/ErrorCard';
import { FoldLine } from '../fold-line/FoldLine';
import { GroupLine } from '../group-line/GroupLine';
import { MessageBubble } from '../message-bubble/MessageBubble';
import { NoticeLine } from '../notice-line/NoticeLine';
import { ReadingPlaceholder } from '../reading-placeholder/ReadingPlaceholder';
import { StepLine } from '../step-line/StepLine';
import { TextBlock } from '../text-block/TextBlock';
import { UnrecognizedLine } from '../unrecognized-line/UnrecognizedLine';
import styles from './ConversationRowView.module.css';

interface ConversationRowViewProps {
	readonly row: ConversationRow;
	/** Whether it is the fold line kept at the top, drawn apart from the rows the list measures. */
	readonly sticky: boolean;
	/** Follows the drawn row's height; null for one the list does not measure. */
	readonly rowRef: ((element: HTMLElement | null) => (() => void) | undefined) | null;
}

function rowContent(row: ConversationRow, sticky: boolean): ReactNode {
	switch (row.kind) {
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
		case 'step':
			return <StepLine row={row} />;
		case 'text':
			return <TextBlock row={row} />;
		case 'unrecognized':
			return <UnrecognizedLine row={row} />;
	}
}

/**
 * One row of the conversation in its column, indented a step for each level it is nested in so the
 * icons of a level line up, with the room before it that tells a new turn from a step of one.
 * Rows are kept objects, so a row draws again only when it changed.
 */
export const ConversationRowView = memo(function ConversationRowView({
	row,
	rowRef,
	sticky,
}: ConversationRowViewProps): ReactNode {
	return (
		<div
			ref={rowRef}
			className={styles['row']}
			data-depth={row.depth}
			data-kind={row.kind}
			data-row-key={sticky ? undefined : row.key}
			data-sticky={sticky ? '' : undefined}
		>
			<div className={styles['column']}>{rowContent(row, sticky)}</div>
		</div>
	);
});
