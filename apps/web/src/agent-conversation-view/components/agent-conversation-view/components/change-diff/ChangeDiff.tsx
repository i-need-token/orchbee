import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import type { ConversationFileChange } from '../../../../../agent-conversation-model';
import { CONVERSATION_LIMITS } from '../../../../../agent-conversation-policy';
import { useConversationText } from '../../hooks/useConversationText';
import { codeLanguage } from '../../utils/codeLanguage';
import { diffLines } from '../../utils/diffLines';
import { guessedLines } from '../../utils/shown-changes';
import { DiffLines } from '../diff-lines/DiffLines';
import styles from './ChangeDiff.module.css';

interface ChangeDiffProps {
	readonly change: ConversationFileChange;
	/** Whether all of a long change's lines show. */
	readonly all: boolean;
	/**
	 * Whether it stands edge to edge in a place of its own to read changes in, which shows more of a
	 * long one at once; else in a box among other things.
	 */
	readonly flush?: boolean;
	/** Shows all of a long change's lines, or only its first again. */
	readonly onShowAll: (all: boolean) => void;
}

/** How many lines of a change show before someone asks for all of them. */
function shownAtFirst({ change }: ConversationFileChange, flush: boolean): number {
	if (flush) return CONVERSATION_LIMITS.changeLines;
	return change === 'created'
		? CONVERSATION_LIMITS.createdFileLines
		: CONVERSATION_LIMITS.diffLines;
}

/**
 * One change to a file, read once it shows: its lines as the product draws a diff, the first of a long
 * change until someone shows all of it, which then scrolls in a box of its own where it stands among
 * other things. While it is read, a place of its own keeps about the room its lines will take. A
 * deleted file says only that, a change the record kept no lines of says so, and so does one that has
 * more lines than there are to show.
 */
export function ChangeDiff({ all, change, flush = false, onShowAll }: ChangeDiffProps): ReactNode {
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
	const limit = shownAtFirst(change, flush);
	const foldable = lines !== null && lines.length > limit;
	const shown = useMemo(
		() => (lines === null || all || !foldable ? lines : lines.slice(0, limit)),
		[all, foldable, limit, lines],
	);
	const status = (words: string): ReactNode => (
		<p className={styles['status']} data-flush={flush ? '' : undefined}>
			{words}
		</p>
	);
	if (change.change === 'deleted') {
		return status(intl.formatMessage(agentConversationMessages.diffDeletedWhole));
	}
	if (diff === null) {
		return status(intl.formatMessage(agentConversationMessages.diffNoContent));
	}
	if (content?.kind === 'unreadable') {
		return status(intl.formatMessage(agentConversationMessages.unreadable));
	}
	if (lines === null || shown === null) {
		const reading = intl.formatMessage(agentConversationMessages.reading);
		if (!flush) return status(reading);
		return (
			<p
				className={styles['status']}
				data-flush=''
				data-reading=''
				style={
					{
						'--ob-comp-agent-conversation-change-height': `${String(guessedLines([change]))}lh`,
					} satisfies React.CSSProperties
				}
			>
				{reading}
			</p>
		);
	}
	const unshown = change.unshown ?? 0;
	const viewer = !flush && all && lines.length > CONVERSATION_LIMITS.diffInPlace;
	return (
		<div className={styles['root']} data-lines-of={change.path}>
			<div
				className={styles['diff']}
				data-flush={flush ? '' : undefined}
				data-viewer={viewer ? '' : undefined}
			>
				<DiffLines
					created={change.change === 'created'}
					language={codeLanguage(change.path)}
					lines={shown}
				/>
			</div>
			{foldable ? (
				<button
					className={styles['toggle']}
					data-flush={flush ? '' : undefined}
					type='button'
					onClick={() => onShowAll(!all)}
				>
					{intl.formatMessage(
						all ? agentConversationMessages.showLess : agentConversationMessages.showAll,
						{ count: lines.length },
					)}
				</button>
			) : null}
			{unshown === 0
				? null
				: status(intl.formatMessage(agentConversationMessages.diffUnshown, { count: unshown }))}
		</div>
	);
}
