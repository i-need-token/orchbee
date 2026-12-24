import type { ReactElement } from 'react';

import { joinClassNames } from '../../joinClassNames';
import styles from './TerminalText.module.css';
import type { TerminalRow, TerminalSegment } from './terminal-row';

/** Who draws the terminal: the Orchbee terminal interface, a Panel of the desktop application, or the
 * plain console of another terminal. */
type TerminalHost = 'terminal' | 'desktop' | 'console';

function Segment({ segment }: { segment: TerminalSegment }): ReactElement | string {
	if (typeof segment === 'string') return segment;
	if (segment.tone === 'bold') return <b>{segment.text}</b>;
	return <span data-tone={segment.tone}>{segment.text}</span>;
}

// A row's identity is its line on the screen, and a segment's its place in the row: rows are
// replaced, never moved.
function byPosition<Item>(items: readonly Item[]): { key: string; item: Item }[] {
	return items.map((item, position) => ({ key: String(position), item }));
}

/**
 * The text area of a drawn terminal. It shows whole rows only, the last ones when the text is
 * taller than the area.
 */
export function TerminalText({
	rows,
	host,
}: {
	rows: readonly TerminalRow[];
	host: TerminalHost;
}): ReactElement {
	return (
		<div className={joinClassNames(styles['area'], styles[host])} data-terminal=''>
			<div className={styles['view']}>
				<div className={styles['rows']}>
					{byPosition(rows).map(({ key, item: row }) => (
						<div
							key={key}
							className={styles['row']}
							data-input={row.input ? '' : undefined}
							data-from={row.cue?.from}
							data-until={row.cue?.until}
							hidden={row.cue?.shown === false}
						>
							{byPosition(row.segments).map(({ key: at, item: segment }) => (
								<Segment key={at} segment={segment} />
							))}
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
