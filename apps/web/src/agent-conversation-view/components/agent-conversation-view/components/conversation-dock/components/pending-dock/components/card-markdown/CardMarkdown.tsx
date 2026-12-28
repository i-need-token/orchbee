import { useMemoizedFn } from '@orchbee/foundation/react';
import { useMemo, useState, type ReactNode } from 'react';

import type { MarkdownMessageFolding } from '../../../../../../../../../markdown-preview';
import { CONVERSATION_LIMITS } from '../../../../../../../../../agent-conversation-policy';
import { useConversationView } from '../../../../../../contexts/conversation-view-context';
import styles from './CardMarkdown.module.css';

interface CardMarkdownProps {
	/** The Markdown the Agent wrote. */
	readonly text: string;
}

const NONE_OPEN: ReadonlySet<string> = new Set();

/**
 * Markdown the Agent wrote in a request, laid out as its messages are, with long code blocks and
 * tables folded the same way; as text where the Markdown chunk did not load.
 */
export function CardMarkdown({ text }: CardMarkdownProps): ReactNode {
	const { markdown: Markdown, messagePorts } = useConversationView();
	const [open, setOpen] = useState(NONE_OPEN);
	const toggle = useMemoizedFn((block: string, opened: boolean) => {
		setOpen((current) => {
			const next = new Set(current);
			if (opened) next.add(block);
			else next.delete(block);
			return next;
		});
	});
	const folding = useMemo(
		(): MarkdownMessageFolding => ({
			codeLines: CONVERSATION_LIMITS.codeBlockLines,
			open,
			tableRows: CONVERSATION_LIMITS.tableRows,
			toggle,
		}),
		[open, toggle],
	);
	if (Markdown === null) return <p className={styles['plain']}>{text}</p>;
	return (
		<div className={styles['root']}>
			<Markdown folding={folding} inCard ports={messagePorts} text={text} writing={false} />
		</div>
	);
}
