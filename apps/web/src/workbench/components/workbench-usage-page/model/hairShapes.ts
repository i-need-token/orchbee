import { barPart } from './barPart';
import type { ChartRoom, ChartShapes } from './chart-shapes';
import { plainColor, type UsageColor } from './usage-colors';
import type { UsageSeriesList } from './usage-series';
import { metricOf, type UsageBucket, type UsageMetric } from './usage-view';

export interface HairShapes extends Pick<ChartShapes, 'edges' | 'peak'> {
	readonly layers: readonly {
		readonly color: UsageColor;
		/** What the part comes to, on the parts below it. */
		readonly path: string;
		/** The same from the ground on, for when this part alone is looked at. */
		readonly alone: string;
	}[];
}

/** How much of the way from one line to the next is ink, and how wide a line gets. */
const INK = 0.62;
const MOST_INK = 8;
/** From this width on, a line ends round. */
const ROUND_FROM = 4;
const ROUND = 2;
/** The room that an amount takes to both sides of its middle. */
const AMOUNT_ROOM = 28;

function drawn(value: number): string {
	return String(Math.round(value * 100) / 100);
}

/**
 * Draws `hairs` as thin lines side by side, those of one unit, such as a day, close together. The
 * parts stand on each other in the order that their colors name.
 */
export function hairShapes(
	hairs: readonly UsageBucket[],
	units: readonly UsageBucket[],
	{ series }: UsageSeriesList,
	metric: UsageMetric,
	grain: number,
	{ height, ratio, top, width }: ChartRoom,
): HairShapes {
	const [first, last] = [units[0]?.from ?? 0, units.at(-1)?.to ?? 1];
	const perMinute = width / Math.max(1, last - first);
	const onScreen = (value: number): number => Math.round(value * ratio) / ratio;
	const edges = [...units.map(({ from }) => from), last].map((minute) =>
		onScreen((minute - first) * perMinute),
	);
	const pitch = Math.max(2, Math.floor(grain * perMinute * ratio)) / ratio;
	const ink = Math.max(1 / ratio, Math.min(MOST_INK, onScreen(pitch * INK), pitch - 1 / ratio));
	const amounts = hairs.map(({ sums }) => metricOf(sums, metric) ?? 0);
	const most = amounts.reduce((largest, amount) => Math.max(largest, amount), 0) || 1;
	const sizeOf = (amount: number): number => (amount / most) * (height - top);

	// The lines of a unit stand in its middle, however many it has.
	const members: number[][] = units.map(() => []);
	let unit = 0;
	for (const [index, { from }] of hairs.entries()) {
		while (from >= (units[unit]?.to ?? Infinity)) unit += 1;
		members[unit]?.push(index);
	}
	const xs: number[] = [];
	for (const [index, inside] of members.entries()) {
		const [from, to] = [edges[index] ?? 0, edges[index + 1] ?? width];
		const whole = (inside.length - 1) * pitch + ink;
		const begins = onScreen(from + Math.max(0, to - from - whole) / 2);
		for (const [place, hair] of inside.entries()) xs[hair] = begins + place * pitch;
	}

	const line = (index: number, head: number, foot: number, end: number): string => {
		const from = xs[index] ?? 0;
		if (ink < ROUND_FROM) {
			return `M${drawn(from)} ${drawn(foot)}V${drawn(head)}h${drawn(ink)}V${drawn(foot)}z`;
		}
		const round = Math.min(ROUND, ink / 2, height - end);
		return barPart({ from, round, to: from + ink, top: end }, head, foot);
	};
	// What was used at all shows, however little it was.
	const visible = (size: number): number => (size === 0 ? 0 : Math.max(size, 1 / ratio));
	const ends = amounts.map((amount) => height - visible(sizeOf(amount)));
	const whole = { amounts, color: plainColor(0) };
	const placeOf = ({ part }: UsageColor): number => (part === 'rest' ? Infinity : part);
	const below = amounts.map(() => 0);
	const layers = [...(series.length === 0 ? [whole] : series)]
		.sort((left, right) => placeOf(left.color) - placeOf(right.color))
		.map((part) => {
			let [path, alone] = ['', ''];
			for (const [index, amount] of part.amounts.entries()) {
				if (amount <= 0) continue;
				const end = ends[index] ?? height;
				const foot = height - sizeOf(below[index] ?? 0);
				below[index] = (below[index] ?? 0) + amount;
				const head = Math.max(end, height - sizeOf(below[index] ?? 0));
				path += line(index, head < end + 1 / ratio ? end : head, foot, end);
				const own = height - visible(sizeOf(amount));
				alone += line(index, own, height, own);
			}
			return { alone, color: part.color, path };
		});
	const sums = units.map(({ sums: said }) => metricOf(said, metric) ?? 0);
	const largest = sums.indexOf(Math.max(...sums));
	const inside = members[largest] ?? [];
	const used = inside.filter((index) => (amounts[index] ?? 0) > 0);
	const [begin, end] = [used[0], used.at(-1)];
	const [from, to] = [xs[begin ?? 0] ?? 0, (xs[end ?? 0] ?? 0) + ink];
	const x = (from + to) / 2;
	const peak =
		metric === 'cache-rate' || units.length < 3 || begin === undefined || end === undefined
			? null
			: {
					reach: begin === end ? null : { from, to },
					unit: largest,
					x,
					// The amount stands clear of whatever is higher beside these lines.
					y: Math.min(...ends.filter((_, index) => Math.abs((xs[index] ?? 0) - x) <= AMOUNT_ROOM)),
				};
	return { edges, layers, peak };
}
