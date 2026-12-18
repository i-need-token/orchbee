import { agentConversationMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import type { ConversationText } from '../../../../../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	type ConversationRow,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useConversationText } from '../../hooks/useConversationText';
import { terminalLines } from '../../utils/terminalLines';
import { CopyButton } from '../copy-button/CopyButton';
import styles from './OutputLines.module.css';

interface OutputLinesProps {
	readonly row: ConversationRow;
	readonly text: ConversationText;
	/** The part of the row under which the text shows in full. */
	readonly part: string;
	/** Whether only its last lines show until it shows in full, as a turn's failed last command's. */
	readonly tail: boolean;
	/** Whether the text is a terminal's output, whose controls the terminal acted on. */
	readonly terminal: boolean;
	/** The name of a button that copies all of it, which shows while the pointer is over it. */
	readonly copyLabel?: string;
	/**
	 * Whether the lines are what a step of a turn's process gave back, which shows a size smaller and
	 * quieter than the answer, as the rest of the process does.
	 */
	readonly quiet?: boolean;
}

/** Lines shown in a viewer of their own, a block of this many at a time. */
const VIEWER_BLOCK = 100;

interface ShownLines {
	readonly head: readonly string[];
	readonly omitted: number;
	readonly tail: readonly string[];
}

function shownLines(lines: readonly string[], tail: boolean): ShownLines {
	const limits = CONVERSATION_LIMITS;
	if (tail) {
		return lines.length > limits.failedTail
			? {
					head: [],
					omitted: lines.length - limits.failedTail,
					tail: lines.slice(-limits.failedTail),
				}
			: { head: lines, omitted: 0, tail: [] };
	}
	return lines.length > limits.outputLines
		? {
				head: lines.slice(0, limits.outputHead),
				omitted: lines.length - limits.outputHead - limits.outputTail,
				tail: lines.slice(-limits.outputTail),
			}
		: { head: lines, omitted: 0, tail: [] };
}

/** Lines as text, a line past the limit cut short with how much of it is left. */
function linesText(intl: IntlShape, lines: readonly string[]): ReactNode[] {
	const nodes: ReactNode[] = [];
	let run: string[] = [];
	lines.forEach((line, index) => {
		if (line.length <= CONVERSATION_LIMITS.lineCharacters) {
			run.push(line);
			return;
		}
		run.push(line.slice(0, CONVERSATION_LIMITS.lineCharacters));
		nodes.push(run.join('\n'));
		run = [];
		nodes.push(
			<span key={index} className={styles['cut']}>
				{intl.formatMessage(agentConversationMessages.lineCut, {
					count: line.length - CONVERSATION_LIMITS.lineCharacters,
				})}
			</span>,
		);
		run.push('');
	});
	nodes.push(run.join('\n'));
	return nodes;
}

/**
 * A text shown as monospace lines that scroll sideways rather than wrap, on the surface its parent
 * gives it: whole when short, otherwise its first and last lines, with a button where the rest would
 * be that shows them there. All of it shows in place up to a limit, and past that in a viewer that
 * scrolls by itself.
 */
export function OutputLines({
	copyLabel,
	part,
	quiet = false,
	row,
	tail,
	terminal,
	text,
}: OutputLinesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { togglePart } = useConversationView();
	const content = useConversationText(text);
	const whole = content?.kind === 'read' ? content.text : null;
	const lines = useMemo(() => {
		if (whole === null) return null;
		if (terminal) return terminalLines(whole);
		const split = whole.split('\n');
		if (split.at(-1) === '') split.pop();
		return split;
	}, [terminal, whole]);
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
	if (lines.length === 0) {
		return (
			<p className={styles['status']}>{intl.formatMessage(agentConversationMessages.noOutput)}</p>
		);
	}
	const all = row.parts.has(part);
	const folded = shownLines(lines, tail);
	const shown = all ? { head: lines, omitted: 0, tail: [] } : folded;
	const viewer = all && lines.length > CONVERSATION_LIMITS.outputInPlace;
	const blocks: (readonly string[])[] = [];
	if (viewer) {
		for (let start = 0; start < lines.length; start += VIEWER_BLOCK) {
			blocks.push(lines.slice(start, start + VIEWER_BLOCK));
		}
	}
	return (
		<div className={styles['root']} data-quiet={quiet ? '' : undefined}>
			{viewer ? (
				<div className={styles['viewer']}>
					{blocks.map((block, index) => (
						// The blocks are fixed slices of the same lines, which never reorder.
						<pre key={index} className={styles['block']}>
							{linesText(intl, block)}
						</pre>
					))}
				</div>
			) : (
				<div className={styles['scroller']}>
					<div className={styles['lines']}>
						{shown.head.length > 0 ? (
							<pre className={styles['text']}>{linesText(intl, shown.head)}</pre>
						) : null}
						{shown.omitted > 0 ? (
							<button
								className={styles['more']}
								type='button'
								onClick={() => togglePart(row, part, true)}
							>
								{intl.formatMessage(
									shown.head.length === 0
										? agentConversationMessages.outputEarlier
										: agentConversationMessages.outputMore,
									{ count: shown.omitted },
								)}
							</button>
						) : null}
						{shown.tail.length > 0 ? (
							<pre className={styles['text']}>{linesText(intl, shown.tail)}</pre>
						) : null}
					</div>
				</div>
			)}
			{all && folded.omitted > 0 ? (
				<button
					className={styles['less']}
					type='button'
					onClick={() => togglePart(row, part, false)}
				>
					{intl.formatMessage(agentConversationMessages.showLess)}
				</button>
			) : null}
			{copyLabel === undefined || whole === null ? null : (
				<span className={styles['copy']}>
					<CopyButton label={copyLabel} text={() => whole} />
				</span>
			)}
		</div>
	);
}
