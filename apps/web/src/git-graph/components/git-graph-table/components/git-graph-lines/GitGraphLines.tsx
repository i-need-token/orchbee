import { Fragment, memo, useId, type ReactNode } from 'react';

import {
	drawGraphChunk,
	graphWidth,
	type GraphDot,
	type GraphMark,
} from '../../../../graph/graph-drawing';
import { GRAPH_CHUNK } from '../../../../graph/graph-layout';
import { GRAPH_ROW, type GraphRowPlaces } from '../../../../graph/graph-row-places';
import type { ShownHistory } from '../../../../model/shown-history';
import styles from './GitGraphLines.module.css';

interface GitGraphLinesProps {
	readonly chunk: number;
	readonly history: ShownHistory;
	readonly markOf: (row: number) => GraphMark;
	/** Goes where the end of a cut line leads; the rows it may lead to are several above a commit. */
	readonly onFollow: (
		rows: readonly number[],
		at: { readonly x: number; readonly y: number },
	) => void;
	/** Where the rows stand that the lines run beside. */
	readonly places: GraphRowPlaces;
}

const LINE = 2;
/** Half the side of what takes the pointer at the end of a cut line. */
const TARGET = 9;

/** How a commit's mark is drawn: what it fills, and the ring around it, each by its radius. */
const MARKS: Readonly<
	Record<GraphMark, { readonly fill: number; readonly hole: number; readonly ring: number }>
> = {
	commit: { fill: 4, hole: 0, ring: 0 },
	head: { fill: 3, hole: 7, ring: 6 },
	merge: { fill: 3, hole: 0, ring: 0 },
	stash: { fill: 0, hole: 5, ring: 4 },
	uncommitted: { fill: 0, hole: 5, ring: 4 },
};

/** The corners of the square a stash is drawn as. */
const STASH_CORNER = 1.5;

function Ring({ dot: { color, mark, x, y } }: { readonly dot: GraphDot }): ReactNode {
	const { ring } = MARKS[mark];
	if (ring === 0) return null;
	return mark === 'stash' ? (
		<rect
			className={styles['ring']}
			data-color={color}
			height={2 * ring}
			rx={STASH_CORNER}
			strokeWidth={LINE}
			width={2 * ring}
			x={x - ring}
			y={y - ring}
		/>
	) : (
		<circle
			className={styles['ring']}
			cx={x}
			cy={y}
			data-color={color}
			r={ring}
			strokeWidth={LINE}
		/>
	);
}

/** The lines and commits of one chunk of rows, which scroll with the rows they stand beside. */
export const GitGraphLines = memo(function GitGraphLines({
	chunk,
	history: { layout },
	markOf,
	onFollow,
	places,
}: GitGraphLinesProps): ReactNode {
	const mask = useId();
	const { dots, paths, stubs } = drawGraphChunk(layout, places, chunk, markOf);
	const width = graphWidth(layout.width);
	const first = chunk * GRAPH_CHUNK;
	const start = places.top(first);
	const height = places.top(Math.min(first + GRAPH_CHUNK, places.count)) - start;
	const holes = dots.filter(({ mark }) => MARKS[mark].hole > 0);
	const lines = (
		<>
			{paths.map(({ color, d, dashed }) => (
				<path
					className={styles['line']}
					d={d}
					data-color={color}
					key={color}
					strokeDasharray={dashed ? '1 4' : undefined}
					strokeWidth={LINE}
				/>
			))}
			{stubs.map(({ arrow, color, d, row, rows, up }) => (
				<path
					className={styles['line']}
					d={rows.length === 0 ? d : d + arrow}
					data-color={color}
					key={`${row}:${up}:${d}`}
					strokeDasharray={rows.length === 0 ? '1 4' : undefined}
					strokeWidth={LINE}
				/>
			))}
		</>
	);
	return (
		<svg
			aria-hidden='true'
			className={styles['root']}
			height={height}
			style={{ '--ob-comp-git-graph-start': `${start}px` }}
			width={width}
		>
			{holes.length === 0 ? (
				lines
			) : (
				<>
					<mask
						height={height + 2 * GRAPH_ROW}
						id={mask}
						maskUnits='userSpaceOnUse'
						width={width}
						x={0}
						y={-GRAPH_ROW}
					>
						<rect fill='white' height={height + 2 * GRAPH_ROW} width={width} y={-GRAPH_ROW} />
						{holes.map(({ mark, row, x, y }) => (
							<circle cx={x} cy={y} fill='black' key={row} r={MARKS[mark].hole} />
						))}
					</mask>
					<g mask={`url(#${mask})`}>{lines}</g>
				</>
			)}
			{dots.map((dot) => (
				<Fragment key={dot.row}>
					<Ring dot={dot} />
					<circle
						className={styles['dot']}
						cx={dot.x}
						cy={dot.y}
						data-color={dot.color}
						r={MARKS[dot.mark].fill}
					/>
				</Fragment>
			))}
			{stubs.map(({ row, rows, up, x, y }) =>
				rows.length === 0 ? null : (
					<rect
						className={styles['target']}
						height={2 * TARGET}
						key={`${row}:${up}:${x}`}
						width={2 * TARGET}
						x={x - TARGET}
						y={y - TARGET}
						onClick={(event) => {
							event.stopPropagation();
							onFollow(rows, { x: event.clientX, y: event.clientY });
						}}
					/>
				),
			)}
		</svg>
	);
});
