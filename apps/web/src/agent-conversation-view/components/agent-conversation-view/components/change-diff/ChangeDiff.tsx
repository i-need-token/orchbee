import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import type { ConversationFileChange } from '../../../../../agent-conversation-model';
import { CONVERSATION_LIMITS } from '../../../../../agent-conversation-policy';
import { useConversationText } from '../../hooks/useConversationText';
import { diffLines, type DiffLine } from '../../utils/diffLines';
import styles from './ChangeDiff.module.css';

interface ChangeDiffProps {
	readonly change: ConversationFileChange;
	/** Whether all of a long change's lines show. */
	readonly all: boolean;
	/** Shows all of a long change's lines, or only its first again. */
	readonly onShowAll: (all: boolean) => void;
}

/** Lines shown in a viewer of their own, a block of this many at a time. */
const VIEWER_BLOCK = 100;

const MARKS: Readonly<Record<Exclude<DiffLine['kind'], 'hunk'>, string>> = {
	added: '+',
	context: '',
	removed: '−',
};

/** `numbered` is whether the change says which lines of the file it is about. */
function lineViews(lines: readonly DiffLine[], numbered: boolean): ReactNode {
	return lines.map((line, index) => (
		// The lines of a change never reorder.
		<div key={index} className={styles['line']} data-kind={line.kind}>
			{numbered ? <span className={styles['number']}>{line.number ?? ''}</span> : null}
			<span className={styles['mark']}>{line.kind === 'hunk' ? '' : MARKS[line.kind]}</span>
			<span className={styles['code']}>{line.kind === 'hunk' ? '⋯' : line.text}</span>
		</div>
	));
}

/**
 * One change to a file, read once it shows: its lines with their numbers where the change tells them,
 * added lines on green and removed ones on red, the first of a long change until someone shows all of
 * it. A deleted file says only that, a change the record kept no lines of says so, and so does one
 * that has more lines than there are to show.
 */
export function ChangeDiff({ all, change, onShowAll }: ChangeDiffProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { diff } = change;
	const content = useConversationText(change.change === 'deleted' ? null : diff);
	const text = content?.kind === 'read' ? content.text : null;
	const lines = useMemo(() => {
		if (text === null) return null;
		const parsed = diffLines(text);
		// The first hunk's header says nothing the line numbers do not.
		return parsed[0]?.kind === 'hunk' ? parsed.slice(1) : parsed;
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
	const numbered = lines.some(({ number }) => number !== null);
	const unshown = change.unshown ?? 0;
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
							{lineViews(block, numbered)}
						</div>
					))
				) : (
					<div className={styles['lines']}>{lineViews(shown, numbered)}</div>
				)}
			</div>
			{foldable ? (
				<button className={styles['toggle']} type='button' onClick={() => onShowAll(!all)}>
					{intl.formatMessage(
						all ? agentConversationMessages.showLess : agentConversationMessages.showAll,
						{ count: lines.length },
					)}
				</button>
			) : null}
			{unshown === 0 ? null : (
				<p className={styles['status']}>
					{intl.formatMessage(agentConversationMessages.diffUnshown, { count: unshown })}
				</p>
			)}
		</div>
	);
}
