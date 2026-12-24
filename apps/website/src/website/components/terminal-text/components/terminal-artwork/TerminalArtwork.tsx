import type { ReactElement } from 'react';

import type { TerminalArt } from '../../terminal-row';
import styles from './TerminalArtwork.module.css';

// The arch of Antigravity CLI, two pixels to a terminal cell, as its welcome draws it: its colors by
// letter, and its pixels, a row of twelve to a string; `.` is none.
const ARCH_COLORS: Readonly<Record<string, string>> = {
	a: '#e69746',
	b: '#dc7b4a',
	c: '#d2b14d',
	d: '#e57646',
	e: '#d9654e',
	f: '#96c35f',
	g: '#b8b55e',
	h: '#db9955',
	i: '#e28548',
	j: '#87b068',
	k: '#c19151',
	l: '#cf5964',
	m: '#84c068',
	n: '#6fae8b',
	o: '#7f8ba8',
	p: '#7276b0',
	q: '#6e72cc',
	r: '#8c65aa',
	s: '#935e94',
	t: '#7392d9',
	u: '#5e80da',
	v: '#80c396',
	w: '#6ea8a8',
	x: '#5680ea',
	y: '#7ab7e1',
	z: '#7aa5c8',
	A: '#4e84f3',
	B: '#6679d3',
	C: '#78b4f0',
};
const ARCH = [
	'.....ab.....',
	'....cade....',
	'...fghide...',
	'...fjkbel...',
	'..mmnopqrs..',
	'..fnt..uqr..',
	'..vw....xq..',
	'.vyz....AxB.',
	'.vC......Ax.',
	'CC........AA',
] as const;

/** The mascot of Claude Code, three terminal rows of nine cells: its body, its legs and its eyes. */
function Mascot(): ReactElement {
	return (
		<svg className={styles['mascot']} viewBox='0 0 18 6' preserveAspectRatio='none'>
			<path
				fill='#d77757'
				d='M3 0H16V2H18V3H16V4H3V3H1V2H3ZM3 4H4V5H3ZM5 4H6V5H5ZM13 4H14V5H13ZM15 4H16V5H15Z'
			/>
			<path fill='#000000' d='M5 1H6V2H5ZM13 1H14V2H13Z' />
		</svg>
	);
}

function Arch(): ReactElement {
	return (
		<svg className={styles['arch']} viewBox='0 0 12 10' preserveAspectRatio='none'>
			{ARCH.flatMap((pixels, y) =>
				[...pixels].map((letter, x) =>
					letter === '.' ? null : (
						<rect
							key={`${String(x)} ${String(y)}`}
							x={x}
							y={y}
							width={1}
							height={1}
							fill={ARCH_COLORS[letter]}
						/>
					),
				),
			)}
		</svg>
	);
}

/** The picture an Agent draws beside its name when it starts, on the cells it takes there. */
export function TerminalArtwork({ art }: { art: TerminalArt }): ReactElement {
	return art === 'claude' ? <Mascot /> : <Arch />;
}
