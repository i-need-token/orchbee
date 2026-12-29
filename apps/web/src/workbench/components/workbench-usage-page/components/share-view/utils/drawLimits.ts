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
	/** What the bar of a meter stands for, and the mark in it. */
	readonly keys: { readonly time: string; readonly used: string };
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
	/** How much of its time is gone, and how much of it is used, from 0 to 1. */
	readonly gone: number | null;
	readonly used: number;
	readonly scarce: boolean;
}

/** The marks of the Agents, by their names, as far as they are there. */
export type AgentMarks = ReadonlyMap<string, CanvasImageSource>;

const LINES = { about: 196, title: 144 } as const;
const SIZES = { lead: 28, title: 72 } as const;
const TITLE_TRACKING = -2;
/** Where the accounts stand. */
const ROOM = { bottom: 668, top: 252 } as const;
const KEYS = { bar: 28, gap: 10, next: 30, tick: 4 } as const;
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
	{ gone, name, reset, scarce, share, used }: PictureWindow,
	{ label, meter, reset: below, share: large, thick, words }: Measures,
	width: number,
	inks: PictureInks,
): void {
	const quiet = { color: inks.muted, size: label };
	write(name, 0, words, quiet);
	write(share, width, words, {
		align: 'right',
		color: scarce ? inks.meter.scarce : inks.text,
		size: large,
		tracking: -1,
		weight: 500,
	});
	const bar = (length: number, ink: string): void => {
		context.fillStyle = ink;
		context.beginPath();
		context.roundRect(0, meter, length, thick, thick / 2);
		context.fill();
	};
	bar(width, inks.meter.whole);
	if (used > 0) {
		bar(Math.max(thick, Math.min(1, used) * width), scarce ? inks.meter.scarce : inks.meter.used);
	}
	if (gone !== null) drawTick(context, gone * width, width, meter, thick, inks);
	if (below !== null && reset !== '') write(reset, 0, below, { ...quiet, size: label * 0.9 });
}

/** The mark where the time has come to, within the meter and parted from what is used. */
function drawTick(
	context: CanvasRenderingContext2D,
	x: number,
	width: number,
	y: number,
	thick: number,
	inks: PictureInks,
): void {
	const [wide, out] = [thick * 0.34, thick * 0.42];
	const at = Math.min(Math.max(x, wide / 2), width - wide / 2);
	for (const [edge, ink] of [
		[wide * 0.7, inks.ground],
		[0, inks.muted],
	] as const) {
		context.fillStyle = ink;
		context.beginPath();
		context.roundRect(
			at - wide / 2 - edge,
			y - out,
			wide + 2 * edge,
			thick + 2 * out,
			edge === 0 ? wide / 2 : 0,
		);
		context.fill();
	}
}

function drawKeys(
	context: CanvasRenderingContext2D,
	write: Write,
	{ time, used }: LimitsPicture['keys'],
	inks: PictureInks,
): void {
	const words = { color: inks.muted, size: NAME_SIZE };
	const middle = LAST_LINE - NAME_SIZE * 0.36;
	let x = PICTURE.margin;
	const key = (width: number, height: number, ink: string, text: string): void => {
		context.fillStyle = ink;
		context.beginPath();
		context.roundRect(x, middle - height / 2, width, height, Math.min(width, height) / 2);
		context.fill();
		x += width + KEYS.gap;
		x += write(text, x, LAST_LINE, words) + KEYS.next;
	};
	key(KEYS.bar, 9, inks.meter.used, used);
	key(KEYS.tick, NAME_SIZE, inks.muted, time);
}
