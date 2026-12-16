import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import type { ConversationFileChange } from '../../../../../agent-conversation-model';
import { CONVERSATION_LIMITS } from '../../../../conversation-display-policy';
import type { ConversationRow } from '../../../../conversation-rows';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useConversationText } from '../../hooks/useConversationText';
import { diffLines, type DiffLine } from '../../utils/diffLines';
import styles from './FileChangeBody.module.css';

interface FileChangeBodyProps {
	readonly change: ConversationFileChange;
	readonly row: ConversationRow;
	/** The part of the row under which all of the change's lines show. */
	readonly part: string;
}

/** Lines shown in a viewer of their own, a block of this many at a time. */
const VIEWER_BLOCK = 100;

const MARKS: Readonly<Record<Exclude<DiffLine['kind'], 'hunk'>, string>> = {
	added: '+',
	context: '',
	removed: '−',
};

function lineView(line: DiffLine, index: number): ReactNode {
	if (line.kind === 'hunk') {
		return (
			<div key={index} className={styles['line']} data-kind='hunk'>
				<span className={styles['number']} />
				<span className={styles['mark']} />
				<span className={styles['code']}>⋯</span>
			</div>
		);
	}
	return (
		<div key={index} className={styles['line']} data-kind={line.kind}>
			<span className={styles['number']}>{line.number ?? ''}</span>
			<span className={styles['mark']}>{MARKS[line.kind]}</span>
			<span className={styles['code']}>{line.text}</span>
		</div>
	);
}

/**
 * One change to a file, read once it shows: its lines with line numbers, added lines on green and
 * removed ones on red, the first of a long change until someone shows all of it. A deleted file says
 * only that, and a change the record kept no lines of says so.
 */
export function FileChangeBody({ change, part, row }: FileChangeBodyProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { togglePart } = useConversationView();
	const { diff } = change;
	const content = useConversationText(change.change === 'deleted' ? null : diff);
	const text = content?.kind === 'read' ? content.text : null;
	const lines = useMemo(() => {
		if (text === null) return null;
		const all = diffLines(text);
		// The first hunk's header says nothing the line numbers do not.
		return all[0]?.kind === 'hunk' ? all.slice(1) : all;
	}, [text]);
	if (change.change === 'deleted') {
		return (
			<p className={styles['status']}>
				{intl.formatMessage(agentConversationMessages.diffDeletedWhole)}
			</p>
		);
	}
	if (diff === null) {
		return (
			<p className={styles['status']}>
				{intl.formatMessage(agentConversationMessages.diffNoContent)}
			</p>
		);
	}
	if (lines === null) {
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
	const limit =
		change.change === 'created'
			? CONVERSATION_LIMITS.createdFileLines
			: CONVERSATION_LIMITS.diffLines;
	const all = row.parts.has(part);
	const foldable = lines.length > limit;
	const shown = all || !foldable ? lines : lines.slice(0, limit);
	const viewer = all && lines.length > CONVERSATION_LIMITS.diffInPlace;
	const blocks: (readonly DiffLine[])[] = [];
	if (viewer) {
		for (let start = 0; start < lines.length; start += VIEWER_BLOCK) {
			blocks.push(lines.slice(start, start + VIEWER_BLOCK));
		}
	}
	return (
		<div className={styles['root']}>
			<div className={styles['diff']} data-viewer={viewer ? '' : undefined}>
				{viewer ? (
					blocks.map((block, blockIndex) => (
						// The blocks are fixed slices of the same lines, which never reorder.
						<div key={blockIndex} className={styles['block']}>
							{block.map((line, lineIndex) => lineView(line, lineIndex))}
						</div>
					))
				) : (
					<div className={styles['lines']}>{shown.map(lineView)}</div>
				)}
			</div>
			{foldable ? (
				<button
					className={styles['toggle']}
					type='button'
					onClick={() => togglePart(row, part, !all)}
				>
					{intl.formatMessage(
						all ? agentConversationMessages.showLess : agentConversationMessages.showAll,
						{ count: lines.length },
					)}
				</button>
			) : null}
		</div>
	);
}
