import type { ReactElement } from 'react';

import { joinClassNames } from '../../joinClassNames';
import { cueOf, present, stillOf, trackOf, typedOf } from '../figure/figure-attributes';
import styles from './TerminalText.module.css';
import { TerminalArtwork } from './components/terminal-artwork/TerminalArtwork';
import type { TerminalRow, TerminalSegment } from './terminal-row';

/** Who draws the terminal: the Orchbee terminal interface, a Panel of the desktop application, or the
 * plain console of another terminal. */
type TerminalHost = 'terminal' | 'desktop' | 'console';

function Segment({ segment }: { segment: TerminalSegment }): ReactElement | string {
	if (typeof segment === 'string') return segment;
	if ('typed' in segment) return <span data-typed={typedOf(segment.typing)}>{segment.typed}</span>;
	if ('clock' in segment)
		return (
			<span
				className={styles['clock']}
				data-clock={stillOf(segment.clock)}
				data-clocks={trackOf(segment.clock)}
			/>
		);
	if ('spinner' in segment)
		return <span className={styles['spinner']} data-spinner={segment.spinner} data-turns='' />;
	if ('cursor' in segment) return <span className={styles['cursor']} />;
	if (segment.tone === 'bold') return <b>{segment.text}</b>;
	// Antigravity CLI writes its blue and its gold in bold.
	if (segment.tone === 'agy' || segment.tone === 'agy-gold')
		return <b data-tone={segment.tone}>{segment.text}</b>;
	return <span data-tone={segment.tone}>{segment.text}</span>;
}

// A row's identity is its line on the screen, and a segment's its place in the row: rows are
// replaced, never moved.
function byPosition<Item>(items: readonly Item[]): { key: string; item: Item }[] {
	return items.map((item, position) => ({ key: String(position), item }));
}

function Rows({ rows }: { rows: readonly TerminalRow[] }): ReactElement[] {
	return byPosition(rows).map(({ key, item: row }) => (
		<div
			key={key}
			className={styles['row']}
			data-band={row.band}
			data-rule={row.rule}
			data-truncated={present(row.cut)}
			data-cue={cueOf(row.cue)}
		>
			{row.art === undefined ? null : <TerminalArtwork art={row.art} />}
			{byPosition(row.segments).map(({ key: at, item: segment }) => (
				<Segment key={at} segment={segment} />
			))}
		</div>
	));
}

/**
 * The text area of a drawn terminal. It shows whole rows only, the last ones when the text is
 * taller than the area. `pinned` are the rows a program that takes the whole screen keeps at the
 * bottom while the others scroll above them. An `agent` wraps its text under the text, two cells in;
 * the terminal wraps any other program's at its edge.
 */
export function TerminalText({
	rows,
	pinned = [],
	agent = false,
	host,
}: {
	rows: readonly TerminalRow[];
	pinned?: readonly TerminalRow[] | undefined;
	agent?: boolean;
	host: TerminalHost;
}): ReactElement {
	return (
		<div
			className={joinClassNames(styles['area'], styles[host])}
			data-agent={agent ? '' : undefined}
			data-terminal=''
		>
			<div className={styles['screen']}>
				<div className={styles['view']}>
					<div className={styles['rows']}>
						<Rows rows={rows} />
					</div>
				</div>
				{pinned.length === 0 ? null : (
					<div className={styles['pinned']}>
						<Rows rows={pinned} />
					</div>
				)}
			</div>
		</div>
	);
}
