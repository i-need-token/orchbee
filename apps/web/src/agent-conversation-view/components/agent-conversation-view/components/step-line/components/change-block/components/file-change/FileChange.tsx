import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { useMemo, type ReactNode } from 'react';

import type { ConversationFileChange } from '../../../../../../../../../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	withoutDirectionControls,
} from '../../../../../../../../conversation-display-policy';
import type { StepRow } from '../../../../../../../../conversation-rows';
import { useConversationView } from '../../../../../../contexts/conversation-view-context';
import { useConversationText } from '../../../../../../hooks/useConversationText';
import { workspacePath } from '../../../../../../utils/conversation-format';
import { diffLines, type DiffLine } from '../../../../../../utils/diffLines';
import styles from './FileChange.module.css';

interface FileChangeProps {
	readonly change: ConversationFileChange;
	/** Its place among the step's changes, under which its parts are kept. */
	readonly index: number;
	readonly row: StepRow;
	/** Whether it shows only its title line until opened, as one of many files a step changed. */
	readonly folds: boolean;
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
 * One file a step changed: its name, the lines added and removed and how the file changed, then the
 * change itself with line numbers, added lines on green and removed ones on red. A long change
 * shows its first lines until someone shows all of it.
 */
export function FileChange({ change, folds, index, row }: FileChangeProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { togglePart, workspace } = useConversationView();
	const filePart = `f${String(index)}`;
	const allPart = `d${String(index)}`;
	const open = !folds || row.parts.has(filePart);
	const { diff } = change;
	// A change shows its lines only opened, and a deleted file's only that it was deleted.
	const content = useConversationText(open && change.change !== 'deleted' ? diff : null);
	const text = content?.kind === 'read' ? content.text : null;
	const lines = useMemo(() => {
		if (text === null) return null;
		const all = diffLines(text);
		// The first hunk's header says nothing the line numbers do not.
		return all[0]?.kind === 'hunk' ? all.slice(1) : all;
	}, [text]);
	const header = (
		<>
			<span className={styles['name']}>
				{withoutDirectionControls(workspacePath(change.path, workspace))}
			</span>
			{change.added === null ? null : (
				<span className={styles['added']}>
					{intl.formatMessage(agentConversationMessages.linesAdded, { count: change.added })}
				</span>
			)}
			{change.removed === null ? null : (
				<span className={styles['removed']}>
					{intl.formatMessage(agentConversationMessages.linesRemoved, { count: change.removed })}
				</span>
			)}
			{change.change === 'created' ? (
				<span className={styles['tag']}>
					{intl.formatMessage(agentConversationMessages.diffCreated)}
				</span>
			) : null}
			{change.change === 'deleted' ? (
				<span className={styles['tag']}>
					{intl.formatMessage(agentConversationMessages.diffDeleted)}
				</span>
			) : null}
			{change.movedTo === null ? null : (
				<span className={styles['tag']}>
					{intl.formatMessage(agentConversationMessages.diffRenamedTo, {
						name: withoutDirectionControls(workspacePath(change.movedTo, workspace)),
					})}
				</span>
			)}
		</>
	);
	let body: ReactNode = null;
	if (open) {
		if (change.change === 'deleted') {
			body = (
				<p className={styles['status']}>
					{intl.formatMessage(agentConversationMessages.diffDeletedWhole)}
				</p>
			);
		} else if (diff === null) {
			body = (
				<p className={styles['status']}>
					{intl.formatMessage(agentConversationMessages.diffNoContent)}
				</p>
			);
		} else if (lines === null) {
			body = (
				<p className={styles['status']}>
					{intl.formatMessage(
						content?.kind === 'unreadable'
							? agentConversationMessages.unreadable
							: agentConversationMessages.reading,
					)}
				</p>
			);
		} else {
			const limit =
				change.change === 'created'
					? CONVERSATION_LIMITS.createdFileLines
					: CONVERSATION_LIMITS.diffLines;
			const all = row.parts.has(allPart);
			const foldable = lines.length > limit;
			const shown = all || !foldable ? lines : lines.slice(0, limit);
			const viewer = all && lines.length > CONVERSATION_LIMITS.diffInPlace;
			const blocks: (readonly DiffLine[])[] = [];
			if (viewer) {
				for (let start = 0; start < lines.length; start += VIEWER_BLOCK) {
					blocks.push(lines.slice(start, start + VIEWER_BLOCK));
				}
			}
			body = (
				<>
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
							onClick={() => togglePart(row, allPart, !all)}
						>
							{intl.formatMessage(
								all ? agentConversationMessages.showLess : agentConversationMessages.showAll,
								{ count: lines.length },
							)}
						</button>
					) : null}
				</>
			);
		}
	}
	return (
		<div className={styles['root']}>
			{folds ? (
				<button
					aria-expanded={open}
					className={styles['header']}
					type='button'
					onClick={() => togglePart(row, filePart, !open)}
				>
					{header}
					<ProductIcon name={open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
				</button>
			) : (
				<div className={styles['header']}>{header}</div>
			)}
			{body}
		</div>
	);
}
