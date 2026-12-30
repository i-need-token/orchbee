import type { LimitLayer } from '../../../../limit-meter/utils/limitLayers';
import {
	beginPicture,
	cutText,
	INSIDE,
	LAST_LINE,
	NAME_SIZE,
	PICTURE,
	type PictureInks,
	signPicture,
	type Write,
} from './picture-frame';

/** How much of their plans a person's accounts have used, written out. */
export interface LimitsPicture {
	readonly title: string;
	/** When it was so. */
	readonly about: string;
	readonly accounts: readonly PictureAccount[];
	/** What the bar and the line of a meter stand for, and what a bar past its line means. */
	readonly keys: { readonly past: string; readonly time: string; readonly used: string };
}

interface PictureAccount {
	readonly agent: string;
	readonly name: string;
	/** Its plan, and the models that its allowances are for. */
	readonly plan: string;
	/** Its short and its long allowance; null for one it does not have. */
	readonly windows: readonly (PictureWindow | null)[];
}

interface PictureWindow {
	readonly name: string;
	/** When it starts again. */
	readonly reset: string;
	readonly share: string;
	/** What its meter shows, each layer over those before it. */
	readonly layers: readonly LimitLayer[];
	/** How much of its time is gone, where the line across it stands; null where that is not known. */
	readonly gone: number | null;
	/** Whether little is left of it. */
	readonly scarce: boolean;
}

/** The marks of the Agents, by their names, as far as they are there. */
export type AgentMarks = ReadonlyMap<string, CanvasImageSource>;

const LINES = { about: 196, title: 144 } as const;
const SIZES = { lead: 28, title: 72 } as const;
const TITLE_TRACKING = -2;
/** Where the accounts stand. */
const ROOM = { bottom: 668, top: 252 } as const;
const KEYS = { gap: 10, high: 8, next: 30, wide: 24 } as const;
/** What parts the use of an allowance from the mark at its end, as a share of the meter's height. */
const CLEAR = 0.4;
/** The line of the time across a meter, as shares of the meter's height: how wide, and how much taller. */
const LINE = { over: 0.4, wide: 0.32 } as const;
const KEY_LINE = { high: 22, wide: 4 } as const;
const COLUMN_GAP = 56;

interface Measures {
	/** Whether its name stands over the meters, which then have the whole width, or before them. */
	readonly over: boolean;
	/** How high an account is, without what parts it from the next. */
	readonly height: number;
	readonly name: number;
	readonly plan: number;
	/** Where the words over a meter stand, the meter itself and the words below it. */
	readonly words: number;
	readonly meter: number;
	readonly reset: number | null;
	readonly label: number;
	readonly share: number;
	readonly thick: number;
}

/** One or two accounts, three, and more of them: the fewer there are, the more each says. */
const FEW: Measures = {
	height: 176,
	label: 26,
	meter: 116,
	name: 32,
	over: true,
	plan: 24,
	reset: 160,
	share: 58,
	thick: 14,
	words: 98,
};
const SOME: Measures = {
	height: 96,
	label: 22,
	meter: 50,
	name: 28,
	over: false,
	plan: 21,
	reset: 92,
	share: 40,
	thick: 11,
	words: 34,
};
const MANY: Measures = { ...SOME, height: 74, reset: null };
const LARGEST = 1.55;
/** What parts two accounts at least, as a share of their height. */
const LEAST_GAP = 0.24;
const NAMES_WIDTH = 336;

function measuresFor(count: number): Measures {
	if (count < 3) return FEW;
	return count === 3 ? SOME : MANY;
}

/** Draws the picture as large as `canvas` is: the same picture in every size. */
export function drawLimits(
	canvas: HTMLCanvasElement,
	{ about, accounts, keys, title }: LimitsPicture,
	inks: PictureInks,
	marks: AgentMarks,
): void {
	const begun = beginPicture(canvas, inks);
	if (begun === null) return;
	const { context, write } = begun;
	const { margin } = PICTURE;
	const lead = { color: inks.muted, size: SIZES.lead };
	const large = { color: inks.text, size: SIZES.title, tracking: TITLE_TRACKING, weight: 500 };
	write(title, margin - 3, LINES.title, large);
	write(about, margin, LINES.about, lead);
	const measures = measuresFor(accounts.length);
	const room = (ROOM.bottom - ROOM.top) / accounts.length;
	const scale = Math.min(LARGEST, room / (measures.height * (1 + LEAST_GAP)));
	// Two meters stand below those of the account above, whether this one has both or not.
	const columns = [0, 1].filter((column) =>
		accounts.some(({ windows }) => windows[column] !== null),
	);
	for (const [index, account] of accounts.entries()) {
		context.save();
		context.translate(margin, ROOM.top + index * room);
		context.scale(scale, scale);
		drawAccount(context, write, account, columns, measures, INSIDE / scale, inks, marks);
		context.restore();
	}
	drawKeys(context, write, keys, inks);
	signPicture(context, write, inks);
}

function drawAccount(
	context: CanvasRenderingContext2D,
	write: Write,
	{ agent, name, plan, windows }: PictureAccount,
	columns: readonly number[],
	measures: Measures,
	width: number,
	inks: PictureInks,
	marks: AgentMarks,
): void {
	const { over } = measures;
	const [named, planned] = [
		{ color: inks.text, size: measures.name, weight: 500 },
		{ color: inks.muted, size: measures.plan },
	];
	const mark = marks.get(agent);
	const size = measures.name;
	if (mark !== undefined) context.drawImage(mark, 0, size * 0.18, size, size);
	const beside = size * 1.4;
	const end = beside + write(name, beside, size, named);
	if (over) write(plan, end + 14, size, planned);
	else write(cutText(context, inks, plan, NAMES_WIDTH - beside, planned), beside, 66, planned);
	const from = over ? 0 : NAMES_WIDTH + COLUMN_GAP;
	const each = (width - from - COLUMN_GAP * (columns.length - 1)) / columns.length;
	for (const [place, column] of columns.entries()) {
		const window = windows[column] ?? null;
		if (window === null) continue;
		context.save();
		context.translate(from + place * (each + COLUMN_GAP), 0);
		drawMeter(context, write, window, measures, each, inks);
		context.restore();
	}
}

function drawMeter(
	context: CanvasRenderingContext2D,
	write: Write,
	{ gone, layers, name, reset, scarce, share }: PictureWindow,
	{ label, meter, reset: below, share: large, thick, words }: Measures,
	width: number,
	inks: PictureInks,
): void {
	const quiet = { color: inks.muted, size: label };
	write(name, 0, words, quiet);
	write(share, width, words, {
		align: 'right',
		color: scarce ? inks.scarce : inks.text,
		size: large,
		tracking: -1,
		weight: 500,
	});
	const marked = layers.some(({ tone }) => tone === 'mark');
	const most = marked ? width - thick * (1 + CLEAR) : width;
	for (const { to, tone } of layers) {
		const length = tone === 'mark' ? thick : Math.max(thick, to * width);
		context.fillStyle = inks.gauges.get(tone) ?? inks.muted;
		context.beginPath();
		context.roundRect(
			tone === 'mark' ? width - thick : 0,
			meter,
			tone === 'used' ? Math.min(length, most) : length,
			thick,
			thick / 2,
		);
		context.fill();
	}
	if (gone !== null) {
		const [wide, over] = [thick * LINE.wide, thick * LINE.over];
		drawLine(context, inks, gone * (width - wide), meter - over, wide, thick + 2 * over);
	}
	if (below !== null && reset !== '') write(reset, 0, below, { ...quiet, size: label * 0.9 });
}

/** Draws the line of the time. */
function drawLine(
	context: CanvasRenderingContext2D,
	inks: PictureInks,
	x: number,
	y: number,
	wide: number,
	high: number,
): void {
	context.fillStyle = inks.gauges.get('time') ?? inks.text;
	context.beginPath();
	context.roundRect(x, y, wide, high, wide / 2);
	context.fill();
}

function drawKeys(
	context: CanvasRenderingContext2D,
	write: Write,
	{ past, time, used }: LimitsPicture['keys'],
	inks: PictureInks,
): void {
	const words = { color: inks.muted, size: NAME_SIZE };
	const middle = LAST_LINE - NAME_SIZE * 0.36;
	let x = PICTURE.margin;
	context.fillStyle = inks.gauges.get('used') ?? inks.muted;
	context.beginPath();
	context.roundRect(x, middle - KEYS.high / 2, KEYS.wide, KEYS.high, KEYS.high / 2);
	context.fill();
	x += KEYS.wide + KEYS.gap;
	x += write(used, x, LAST_LINE, words) + KEYS.next;
	drawLine(context, inks, x, middle - KEY_LINE.high / 2, KEY_LINE.wide, KEY_LINE.high);
	x += KEY_LINE.wide + KEYS.gap;
	x += write(time, x, LAST_LINE, words) + KEYS.next;
	write(past, x, LAST_LINE, words);
}
