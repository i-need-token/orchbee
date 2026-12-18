import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import type { MarkdownMessageFolding } from '../../../../../markdown-preview';
import { CONVERSATION_LIMITS, type TextRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useConversationText } from '../../hooks/useConversationText';
import { messageTime } from '../../utils/messageTime';
import { CopyButton } from '../copy-button/CopyButton';
import styles from './TextBlock.module.css';

interface TextBlockProps {
	readonly row: TextRow;
}

/**
 * Text the Agent wrote, in Markdown: its answer, a note it left the person while it went on, under a
 * small label, or a remark among its steps. A long answer shows as rows of its own pieces, the last
 * of which copies all of it and says when it was written, once it is. Text still being written grows
 * at its end.
 */
export function TextBlock({ row }: TextBlockProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { markdown: Markdown, messagePorts, today, togglePart } = useConversationView();
	const { text } = row.message;
	const content = useConversationText(text);
	const whole = content?.kind === 'read' ? content.text : null;
	const shown =
		whole === null || row.piece === null ? whole : whole.slice(row.piece.start, row.piece.end);
	const folding = useMemo(
		(): MarkdownMessageFolding => ({
			codeLines: CONVERSATION_LIMITS.codeBlockLines,
			open: row.parts,
			tableRows: CONVERSATION_LIMITS.tableRows,
			toggle: (block, open) => togglePart(row, block, open),
		}),
		[row, togglePart],
	);
	const last = row.piece === null || (whole !== null && row.piece.end >= whole.length);
	let body: ReactNode;
	if (shown === null) {
		body = (
			<p className={styles['status']}>
				{intl.formatMessage(
					content?.kind === 'unreadable'
						? agentConversationMessages.unreadable
						: agentConversationMessages.reading,
				)}
			</p>
		);
	} else if (Markdown === null) {
		body = <p className={styles['plain']}>{shown}</p>;
	} else {
		body = (
			<Markdown
				folding={folding}
				ports={messagePorts}
				quiet={row.role === 'process'}
				text={shown}
				writing={row.writing && last}
			/>
		);
	}
	return (
		<div className={styles['root']} data-role={row.role}>
			{row.role === 'note' ? (
				<p className={styles['label']}>{intl.formatMessage(agentConversationMessages.textNote)}</p>
			) : null}
			{body}
			{row.role === 'answer' && last && !row.writing && whole !== null ? (
				<div className={styles['actions']}>
					<CopyButton
						label={intl.formatMessage(agentConversationMessages.copyAnswer)}
						text={() => whole}
					/>
					{row.message.time === null ? null : (
						<span className={styles['time']}>{messageTime(intl, row.message.time, today)}</span>
					)}
				</div>
			) : null}
		</div>
	);
}
