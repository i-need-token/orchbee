import {
	scmGraphCircleColor,
	scmGraphColumn,
	type ScmGraphColor,
	type ScmGraphLane,
	type ScmGraphRow,
} from './scm-graph-lanes';

/** A lane's width, and half a row's height, in pixels. */
const LANE = 11;
/** A row's height, in pixels. */
export const SCM_GRAPH_ROW = 2 * LANE;
/** The radius of the corners of a lane that moves left. */
const CORNER = 5;
const RADIUS = 4;

export interface ScmGraphPath {
	readonly color: ScmGraphColor;
	readonly d: string;
}

interface ScmGraphCircle {
	readonly center: number;
	/** The color it is filled with; null for the background's. */
	readonly fill: ScmGraphColor | null;
	readonly radius: number;
	/** The color of its dashed outline; null for a full one in the background's color. */
	readonly stroke: ScmGraphColor | null;
	readonly strokeWidth: number;
}

/** What one row of the graph draws in a row's height, the circles over the paths. */
export interface ScmGraphDrawing {
	readonly circles: readonly ScmGraphCircle[];
	readonly paths: readonly ScmGraphPath[];
	readonly width: number;
}

/** The width of a row's lanes and of the margins beside them. */
function scmGraphWidth(lanes: number): number {
	return LANE * (lanes + 1);
}

/** Where a lane runs. */
function scmGraphLaneX(lane: number): number {
	return LANE * (lane + 1);
}

/** What VS Code draws beside what lies below a row: the lanes it leads on. */
export function scmGraphPassing(
	lanes: readonly ScmGraphLane[],
): Pick<ScmGraphDrawing, 'paths' | 'width'> {
	return {
		paths: lanes.map(({ color }, index) => ({
			color,
			d: `M ${scmGraphLaneX(index)} 0 V ${SCM_GRAPH_ROW}`,
		})),
		width: scmGraphWidth(lanes.length),
	};
}

/** How VS Code draws a row: the lanes that pass it, those that end and start in it, and its circle. */
export function scmGraphDrawing(
	row: Pick<ScmGraphRow<{ readonly id: string }>, 'id' | 'input' | 'kind' | 'output' | 'parents'>,
): ScmGraphDrawing {
	const { id, input, kind, output, parents } = row;
	const column = scmGraphColumn(row);
	const color = scmGraphCircleColor(row);
	const x = scmGraphLaneX(column);
	const paths: ScmGraphPath[] = [];
	// The lane below that the next passing lane continues as.
	let below = 0;
	for (const [index, lane] of input.entries()) {
		const laneX = scmGraphLaneX(index);
		if (lane.id === id) {
			if (index === column) below += 1;
			else {
				paths.push({
					color: lane.color,
					d: `M ${laneX} 0 A ${LANE} ${LANE} 0 0 1 ${laneX - LANE} ${LANE} H ${x}`,
				});
			}
			continue;
		}
		if (output[below]?.id !== lane.id) continue;
		const belowX = scmGraphLaneX(below);
		paths.push({
			color: lane.color,
			d:
				index === below
					? `M ${laneX} 0 V ${SCM_GRAPH_ROW}`
					: `M ${laneX} 0 V ${LANE - CORNER} ` +
						`A ${CORNER} ${CORNER} 0 0 1 ${laneX - CORNER} ${LANE} H ${belowX + CORNER} ` +
						`A ${CORNER} ${CORNER} 0 0 0 ${belowX} ${LANE + CORNER} V ${SCM_GRAPH_ROW}`,
		});
		below += 1;
	}
	const outputIds = output.map((lane) => lane.id);
	for (const parent of parents.slice(1)) {
		const index = outputIds.lastIndexOf(parent);
		const lane = output[index];
		if (lane === undefined) continue;
		const laneX = scmGraphLaneX(index);
		const start = laneX - LANE;
		paths.push({
			color: lane.color,
			d: `M ${start} ${LANE} A ${LANE} ${LANE} 0 0 1 ${laneX} ${SCM_GRAPH_ROW} M ${start} ${LANE} H ${x}`,
		});
	}
	const above = input[column];
	if (above !== undefined) paths.push({ color: above.color, d: `M ${x} 0 V ${LANE}` });
	if (parents.length > 0) paths.push({ color, d: `M ${x} ${LANE} V ${SCM_GRAPH_ROW}` });
	return {
		circles: circles(kind, parents.length).map((circle) => ({
			center: x,
			fill: circle.fill === true ? color : null,
			radius: circle.radius,
			stroke: circle.dashed === true ? color : null,
			strokeWidth: circle.strokeWidth,
		})),
		paths,
		width: scmGraphWidth(Math.max(input.length, output.length, 1)),
	};
}

interface CircleShape {
	readonly dashed?: boolean;
	readonly fill?: boolean;
	readonly radius: number;
	readonly strokeWidth: number;
}

/** The circles of a row, each over the one before it. */
function circles(kind: ScmGraphRow<never>['kind'], parents: number): readonly CircleShape[] {
	switch (kind) {
		case 'head':
			return [
				{ fill: true, radius: RADIUS + 3, strokeWidth: 2 },
				{ radius: 2, strokeWidth: 4 },
			];
		case 'incoming':
		case 'outgoing':
			return [
				{ fill: true, radius: RADIUS + 3, strokeWidth: 2 },
				{ radius: RADIUS + 1, strokeWidth: 3 },
				{ dashed: true, radius: RADIUS + 1, strokeWidth: 1 },
			];
		case 'commit':
			return parents > 1
				? [
						{ fill: true, radius: RADIUS + 2, strokeWidth: 2 },
						{ fill: true, radius: RADIUS - 1, strokeWidth: 2 },
					]
				: [{ fill: true, radius: RADIUS + 1, strokeWidth: 2 }];
	}
}
