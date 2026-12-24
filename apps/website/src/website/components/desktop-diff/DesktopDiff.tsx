import type { ReactElement } from 'react';

import { cueOf } from '../figure/figure-attributes';
import type { Cue } from '../figure/tellStory';
import { colorCode } from './colorCode';
import styles from './DesktopDiff.module.css';

/** A line of a changed file: `-` before one the change took away, `+` before one it added, a space
 * before one it left. `⟦` and `⟧` stand around what it touched within a line. */
export type DiffLine = `${'-' | '+' | ' '}${string}`;

const CHANGES = { '-': 'removed', '+': 'added' } as const;
const SIGNS = { removed: '−', added: '+' } as const;

interface NumberedLine {
	readonly change: 'removed' | 'added' | undefined;
	readonly before: number | undefined;
	readonly after: number | undefined;
	readonly text: string;
}

function changeOf(line: DiffLine): NumberedLine['change'] {
	const [sign] = line;
	return sign === '-' || sign === '+' ? CHANGES[sign] : undefined;
}

/** Numbers the lines in the file as it was and as it is. */
function numbered(lines: readonly DiffLine[]): readonly NumberedLine[] {
	let before = 0;
	let after = 0;
	return lines.map((line) => {
		const change = changeOf(line);
		if (change !== 'added') before += 1;
		if (change !== 'removed') after += 1;
		return {
			change,
			before: change === 'added' ? undefined : before,
			after: change === 'removed' ? undefined : after,
			text: line.slice(1),
		};
	});
}

/**
 * A changed file as the product's editor shows it where there is no room for two sides: every line with
 * its number before and after the change, the sign of a line taken away or added, and its code, whose
 * changed parts stand out from the line.
 */
export function DesktopDiff({
	lines,
	cue,
}: {
	lines: readonly DiffLine[];
	cue: Cue;
}): ReactElement {
	const rows = numbered(lines);
	const code = colorCode(rows.map(({ text }) => text));
	return (
		<div className={styles['diff']} data-cut='' data-cue={cueOf(cue)}>
			{rows.map(({ change, before, after }, row) => (
				<div
					className={styles['line']}
					data-change={change}
					key={`${String(before)}:${String(after)}`}
				>
					<span className={styles['number']}>{before}</span>
					<span className={styles['number']}>{after}</span>
					<span className={styles['sign']}>{change === undefined ? null : SIGNS[change]}</span>
					<span className={styles['code']}>
						{code[row]?.map(({ text, role, changed }, part) => (
							<span
								key={`${String(part)}:${text}`}
								data-role={role}
								data-changed={changed ? '' : undefined}
							>
								{text}
							</span>
						))}
					</span>
				</div>
			))}
		</div>
	);
}
