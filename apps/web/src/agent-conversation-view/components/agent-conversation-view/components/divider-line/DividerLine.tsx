import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { useMemo, type ReactNode } from 'react';

import type { MarkdownMessageFolding } from '../../../../../markdown-preview';
import { CONVERSATION_LIMITS } from '../../../../conversation-display-policy';
import type { DividerRow } from '../../../../conversation-rows';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useConversationText } from '../../hooks/useConversationText';
import { firstLines, lineCount } from '../../utils/conversation-format';
import styles from './DividerLine.module.css';

interface DividerLineProps {
	readonly row: DividerRow;
}

const CURRENT_YEAR = new Date().getFullYear();

/** A compaction's summary, read and drawn only once someone opens it, folded past its first lines. */
function CompactionSummary({ row }: DividerLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { markdown: Markdown, messagePorts, togglePart } = useConversationView();
	const summary = row.divider.kind === 'compaction' ? row.divider.summary : null;
	const content = useConversationText(summary);
	const folding = useMemo(
		(): MarkdownMessageFolding => ({
			codeLines: CONVERSATION_LIMITS.codeBlockLines,
			open: row.parts,
			tableRows: CONVERSATION_LIMITS.tableRows,
			toggle: (block, open) => togglePart(row, block, open),
		}),
		[row, togglePart],
	);
	if (summary === null) {
		return (
			<p className={styles['status']}>{intl.formatMessage(agentConversationMessages.noSummary)}</p>
		);
	}
	const whole = content?.kind === 'read' ? content.text : null;
	if (whole === null) {
		return (
			<p className={styles['status']}>
				{intl.formatMessage(
					content?.kind === 'unreadable'
						? agentConversationMessages.unreadable
						: agentConversationMessages.reading,
				)}
			</p>
		);
	}
	const lines = lineCount(whole);
	const foldable = lines > CONVERSATION_LIMITS.summaryLines;
	const all = row.parts.has('all');
	const shown = foldable && !all ? firstLines(whole, CONVERSATION_LIMITS.summaryLines) : whole;
	return (
		<div className={styles['summary']}>
			{Markdown === null ? (
				<p className={styles['plain']}>{shown}</p>
			) : (
				<Markdown folding={folding} ports={messagePorts} text={shown} />
			)}
			{foldable ? (
				<button
					className={styles['toggle']}
					type='button'
					onClick={() => togglePart(row, 'all', !all)}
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

/** A line across the conversation with a word in its middle: a new day, a compaction or a rewind. */
export function DividerLine({ row }: DividerLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const { divider } = row;
	let label: ReactNode;
	switch (divider.kind) {
		case 'date':
			label = intl.formatDate(divider.time, {
				day: 'numeric',
				month: 'short',
				weekday: 'short',
				...(new Date(divider.time).getFullYear() === CURRENT_YEAR ? {} : { year: 'numeric' }),
			});
			break;
		case 'rewind':
			label = intl.formatMessage(agentConversationMessages.rewind, { count: divider.turns });
			break;
		case 'compaction':
			label = (
				<button
					aria-expanded={row.open}
					className={styles['toggle']}
					type='button'
					onClick={() => toggle(row, !row.open)}
				>
					{intl.formatMessage(agentConversationMessages.compaction)}
					<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
				</button>
			);
			break;
	}
	return (
		<div className={styles['root']}>
			<div className={styles['line']}>
				<span className={styles['rule']} />
				<span className={styles['label']}>{label}</span>
				<span className={styles['rule']} />
			</div>
			{divider.kind === 'compaction' && row.open ? <CompactionSummary row={row} /> : null}
		</div>
	);
}
