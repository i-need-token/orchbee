import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import type { ConversationText } from '../../../../../agent-conversation-model';
import type { MarkdownMessageFolding } from '../../../../../markdown-preview';
import {
	CONVERSATION_LIMITS,
	type ConversationRow,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useConversationText } from '../../hooks/useConversationText';
import { firstLines, lineCount } from '../../utils/conversation-format';
import styles from './FoldedMarkdown.module.css';

interface FoldedMarkdownProps {
	readonly row: ConversationRow;
	readonly text: ConversationText;
	/** The lines it shows until someone shows all of it. */
	readonly lines: number;
	/**
	 * The part of the row under which it shows in full, which also keeps its own code blocks and
	 * tables apart from another text's in the same row.
	 */
	readonly part: string;
	/** Whether it ranks under the answers but stays as easy to read, as a side question's answer. */
	readonly small?: boolean;
}

/**
 * Markdown an Agent wrote, laid out as an answer is, folded to its first lines until someone shows
 * all of it: a subagent's task or result, a message to another Agent, a summary, the answer to a
 * question asked on the side. One without words is one the Agent keeps encrypted, which it says
 * instead.
 */
export function FoldedMarkdown({
	lines: limit,
	part,
	row,
	small = false,
	text,
}: FoldedMarkdownProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { markdown: Markdown, messagePorts, togglePart } = useConversationView();
	const content = useConversationText(text);
	const folding = useMemo((): MarkdownMessageFolding => {
		const prefix = `${part}:`;
		const open = new Set<string>();
		for (const opened of row.parts) {
			if (opened.startsWith(prefix)) open.add(opened.slice(prefix.length));
		}
		return {
			codeLines: CONVERSATION_LIMITS.codeBlockLines,
			open,
			tableRows: CONVERSATION_LIMITS.tableRows,
			toggle: (block, opened) => togglePart(row, `${prefix}${block}`, opened),
		};
	}, [part, row, togglePart]);
	const whole = content?.kind === 'read' ? content.text : '';
	if (whole === '') {
		let status = agentConversationMessages.reading;
		if (content?.kind === 'read') status = agentConversationMessages.encrypted;
		else if (content?.kind === 'unreadable') status = agentConversationMessages.unreadable;
		return <p className={styles['status']}>{intl.formatMessage(status)}</p>;
	}
	const lines = lineCount(whole);
	const foldable = lines > limit;
	const all = row.parts.has(part);
	const shown = foldable && !all ? firstLines(whole, limit) : whole;
	return (
		<div className={styles['root']}>
			{Markdown === null ? (
				<p className={styles['plain']}>{shown}</p>
			) : (
				<Markdown
					folding={folding}
					ports={messagePorts}
					small={small}
					text={shown}
					writing={false}
				/>
			)}
			{foldable ? (
				<button
					className={styles['toggle']}
					type='button'
					onClick={() => togglePart(row, part, !all)}
				>
					{intl.formatMessage(
						all ? agentConversationMessages.showLess : agentConversationMessages.showAll,
						{ count: lines },
					)}
				</button>
			) : null}
		</div>
	);
}
