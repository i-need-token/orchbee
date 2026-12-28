import { memo, useMemo, type ReactNode } from 'react';

import { CodeRuns, type CodeEditorCodeLines } from '../../../../../code-editor';
import { useColoredLines } from '../../hooks/useColoredLines';
import { changedWords, type LinePart } from '../../utils/changedWords';
import type { DiffLine } from '../../utils/diffLines';
import styles from './DiffLines.module.css';

interface DiffLinesProps {
	/** The change's lines, the same object while they are the same. */
	readonly lines: readonly DiffLine[];
	/** The language of the file, as its name says it, in whose colors the lines show. */
	readonly language: string;
	/** Whether the lines are all of a new file, which has nothing around it to stand out from. */
	readonly created: boolean;
}

type Runs = CodeEditorCodeLines[number];

/** Lines laid out a block of this many at a time, as each comes near sight. */
const BLOCK = 100;

const MARKS: Readonly<Record<Exclude<DiffLine['kind'], 'hunk'>, string>> = {
	added: '+',
	context: '',
	removed: '−',
};

/** The part of a line's runs from `start` up to `end`. */
function runsBetween(runs: Runs, start: number, end: number): Runs {
	const between: { role: Runs[number]['role']; text: string }[] = [];
	let at = 0;
	for (const { role, text } of runs) {
		const part = text.slice(Math.max(0, start - at), Math.max(0, end - at));
		if (part !== '') between.push({ role, text: part });
		at += text.length;
	}
	return between;
}

/** A line's code in its colors, the words that changed in it on a stronger fill. */
function code(line: DiffLine, colors: Runs | null, words: LinePart | undefined): ReactNode {
	const runs = colors ?? [{ role: null, text: line.text }];
	if (words === undefined) return <CodeRuns runs={runs} />;
	return (
		<>
			<CodeRuns runs={runsBetween(runs, 0, words.start)} />
			<span className={styles['words']}>
				<CodeRuns runs={runsBetween(runs, words.start, words.end)} />
			</span>
			<CodeRuns runs={runsBetween(runs, words.end, line.text.length)} />
		</>
	);
}

/**
 * The lines of a change to a file, in the colors of its language: what came and what went on the fills
 * of the product's own diffs, with a sign beside it, the words that changed stronger, and the line's
 * number in the file where the change tells it. A line too long for its room goes on under itself, so
 * that nothing scrolls sideways.
 */
export const DiffLines = memo(function DiffLines({
	created,
	language,
	lines,
}: DiffLinesProps): ReactNode {
	const colors = useColoredLines(lines, language);
	const words = useMemo(() => changedWords(lines), [lines]);
	let last: number | null = null;
	for (const { number } of lines) if (number !== null) last = Math.max(last ?? 0, number);
	const blocks: number[] = [];
	for (let start = 0; start < lines.length; start += BLOCK) blocks.push(start);
	return (
		<div
			className={styles['root']}
			data-created={created ? '' : undefined}
			style={
				{
					'--ob-comp-agent-conversation-change-number-width': `${String(String(last ?? 0).length)}ch`,
				} satisfies React.CSSProperties
			}
		>
			{blocks.map((start) => (
				// The blocks are fixed slices of the same lines, which never reorder.
				<div
					key={start}
					className={styles['block']}
					style={
						{
							'--ob-comp-agent-conversation-change-block-height': `${String(Math.min(BLOCK, lines.length - start))}lh`,
						} satisfies React.CSSProperties
					}
				>
					{lines.slice(start, start + BLOCK).map((line, offset) => {
						const index = start + offset;
						return (
							<div key={index} className={styles['line']} data-kind={line.kind}>
								{last === null ? null : (
									<span className={styles['number']}>{line.number ?? ''}</span>
								)}
								{created ? null : (
									<span className={styles['mark']}>
										{line.kind === 'hunk' ? '' : MARKS[line.kind]}
									</span>
								)}
								<span className={styles['code']}>
									{line.kind === 'hunk' ? '⋯' : code(line, colors(index), words.get(index))}
								</span>
							</div>
						);
					})}
				</div>
			))}
		</div>
	);
});
