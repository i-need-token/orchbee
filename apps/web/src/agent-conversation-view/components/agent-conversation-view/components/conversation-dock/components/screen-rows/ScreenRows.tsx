import { memo, type ReactNode } from 'react';

import type {
	AgentScreenColor,
	AgentScreenRow,
	AgentScreenStretch,
} from '../../../../../../../agent-conversation-model';
import styles from './ScreenRows.module.css';

/** A line across the screen, or the edge of a frame, of which more says no more. */
const LINE = /^[\s\u2500-\u257F▁▔_=-]+$/u;

interface ScreenRowsProps {
	readonly rows: readonly AgentScreenRow[];
	/** Whether each row keeps to one line, cut short where it is longer. */
	readonly cut?: boolean | undefined;
}

/** A color the terminal's theme names, as the window's theme has it, or one the Agent gave itself. */
function cssColor(color: AgentScreenColor): string {
	return typeof color === 'string'
		? color
		: `var(--ob-comp-workbench-terminal-ansi-${String(color)})`;
}

function isLine(row: AgentScreenRow): boolean {
	return LINE.test(row.map(({ text }) => text).join(''));
}

/** What a row holds, with the look of its own that a stretch of it has. */
function drawn(row: AgentScreenRow): readonly ReactNode[] {
	let column = 0;
	return row.map((stretch) => {
		const {
			background,
			bold,
			dim,
			foreground,
			inverse,
			italic,
			text,
			underline,
		}: AgentScreenStretch = stretch;
		const start = column;
		column += text.length;
		let ink = foreground === undefined ? undefined : cssColor(foreground);
		let ground = background === undefined ? undefined : cssColor(background);
		if (inverse === true) {
			[ink, ground] = [
				ground ?? 'var(--ob-sys-color-surface-conversation)',
				ink ?? 'var(--ob-sys-color-text-muted)',
			];
		}
		return (
			<span
				key={start}
				className={styles['stretch']}
				data-bold={bold === true ? '' : undefined}
				data-dim={dim === true ? '' : undefined}
				data-italic={italic === true ? '' : undefined}
				data-underline={underline === true ? '' : undefined}
				style={{
					'--ob-comp-agent-conversation-screen-ground': ground,
					'--ob-comp-agent-conversation-screen-ink': ink,
				}}
			>
				{text}
			</span>
		);
	});
}

/**
 * Rows that an Agent draws in its terminal, as text: quiet, with the colors and the weight that the
 * Agent gave each stretch, in the colors of the window's terminal theme. A row longer than the view
 * goes on in a line of its own, so that all it says shows.
 */
export const ScreenRows = memo(function ScreenRows({ cut, rows }: ScreenRowsProps): ReactNode {
	return (
		<div className={styles['root']} data-cut={cut === true ? '' : undefined} dir='ltr'>
			{rows.map((row, index) => (
				<div key={index} className={styles['row']} data-line={isLine(row) ? '' : undefined}>
					{drawn(row)}
				</div>
			))}
		</div>
	);
});
