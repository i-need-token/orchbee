import type { TrendRoom, TrendShapes } from '../../../model/trendShapes';
import type { TrendMark } from '../../../model/trendMarks';
import type { UsageColor } from '../../../model/usage-series';

/** Everything the picture says, written out. */
export interface UsagePicture {
	readonly amount: string;
	/** What the amount counts, beside it. */
	readonly what: string;
	/** The time, and what the numbers are narrowed to. */
	readonly about: string;
	/** The other numbers of that time. */
	readonly facts: readonly PictureFact[];
	/** What the curve is divided into, the most important first. */
	readonly parts: readonly PicturePart[];
	/** The curve as it fits into a room. */
	readonly curve: (room: TrendRoom) => TrendShapes;
	readonly marks: (shapes: TrendShapes) => readonly PictureMark[];
	readonly tickName: (amount: number) => string;
	/** What the highest point, by its place, comes to. */
	readonly peakName: (index: number) => string;
}

interface PictureMark extends Pick<TrendMark, 'index'> {
	readonly text: string;
}

interface PictureFact {
	readonly amount: string;
	readonly name: string;
}

interface PicturePart extends PictureFact {
	readonly color: UsageColor;
}

/** One color of the curve's parts, with how strong it is below the line. */
interface PictureInk {
	readonly color: string;
	readonly strength: number;
}

/** The colors and the typeface of the theme the picture is in. */
export interface PictureInks {
	readonly font: string;
	readonly ground: string;
	readonly line: string;
	readonly muted: string;
	/** What a part can have, the gray of the rest last. */
	readonly parts: readonly PictureInk[];
	readonly text: string;
}

interface Words {
	readonly align?: CanvasTextAlign;
	readonly color: string;
	readonly size: number;
	readonly tracking?: number;
	readonly weight?: number;
}

/** The picture's own measure, and how many pixels it has for each once it leaves the page. */
export const PICTURE = { height: 800, margin: 72, scale: 2, width: 1_200 } as const;
const INSIDE = PICTURE.width - 2 * PICTURE.margin;
const RIGHT = PICTURE.margin + INSIDE;
const GUTTER = 72;
const CURVE = { bottom: 650, top: 236 } as const;
const LINES = { about: 204, amount: 150, fact: 32, facts: 74, last: 728 } as const;
const LEGEND = { amount: 10, line: 36, name: 25, next: 32 } as const;
/** How small the names get to stay on one line. */
const LEAST_LEGEND = 0.85;
const SIZES = { amount: 112, axis: 18, facts: 22, lead: 28 } as const;
const AMOUNT_TRACKING = -4;
const FACT_GAP = 28;
const SWATCH = 15;
const LINE_WIDTH = 3.5;
/** How much of a part's color is left at the ground, as on the page. */
const FADED = 0.45;
const NAME = 'Orchbee';

/** Makes the next words look like `words` and says how wide `text` gets. */
function measure(
	context: CanvasRenderingContext2D,
	{ font }: PictureInks,
	text: string,
	{ align = 'left', color, size, tracking = 0, weight = 400 }: Words,
): number {
	context.font = `${weight} ${size}px ${font}`;
	context.fillStyle = color;
	context.letterSpacing = `${tracking}px`;
	context.textAlign = align;
	return context.measureText(text).width;
}

type Write = (text: string, x: number, y: number, words: Words) => number;

/** Draws the picture as large as `canvas` is: the same picture in every size. */
export function drawPicture(
	canvas: HTMLCanvasElement,
	picture: UsagePicture,
	inks: PictureInks,
): void {
	const context = canvas.getContext('2d');
	if (context === null) return;
	const write: Write = (text, x, y, words) => {
		const width = measure(context, inks, text, words);
		context.fillText(text, x, y);
		return width;
	};
	const scale = canvas.width / PICTURE.width;
	context.setTransform(scale, 0, 0, scale, 0, 0);
	context.fillStyle = inks.ground;
	context.fillRect(0, 0, PICTURE.width, PICTURE.height);
	writeHead(context, write, picture, inks);
	const from = { color: inks.text, size: SIZES.facts, weight: 600 };
	const beside = INSIDE - measure(context, inks, NAME, from) - 2 * LEGEND.next;
	const legend = legendOf(picture.parts, beside, ({ amount, name }) =>
		[name, amount].map((text) => measure(context, inks, text, { ...from, weight: 400 })),
	);
	const above = (legend.lines.length - 1) * LEGEND.line;
	context.save();
	context.translate(PICTURE.margin, CURVE.top);
	drawCurve(context, write, picture, inks, {
		height: CURVE.bottom - CURVE.top - above,
		lines: 4,
		top: 40,
		width: INSIDE - GUTTER,
	});
	context.restore();
	for (const [index, line] of legend.lines.entries()) {
		context.save();
		context.translate(PICTURE.margin, LINES.last - above + index * LEGEND.line);
		context.scale(legend.scale, legend.scale);
		drawLegend(context, write, line, inks);
		context.restore();
	}
	write(NAME, RIGHT, LINES.last, { ...from, align: 'right' });
}

function writeHead(
	context: CanvasRenderingContext2D,
	write: Write,
	{ about, amount, facts, what }: UsagePicture,
	inks: PictureInks,
): void {
	const lead = { color: inks.muted, size: SIZES.lead };
	const width = write(amount, PICTURE.margin - 4, LINES.amount, {
		color: inks.text,
		size: SIZES.amount,
		tracking: AMOUNT_TRACKING,
		weight: 600,
	});
	write(what, PICTURE.margin + width + 12, LINES.amount, lead);
	write(cutText(context, inks, about, INSIDE, lead), PICTURE.margin, LINES.about, lead);
	const words = { color: inks.muted, size: SIZES.facts };
	const widest = (texts: readonly string[]): number =>
		texts.reduce((most, text) => Math.max(most, measure(context, inks, text, words)), 0);
	const names = widest(facts.map(({ name }) => name));
	const amounts = widest(facts.map((fact) => fact.amount));
	for (const [index, fact] of facts.entries()) {
		const y = LINES.facts + index * LINES.fact;
		write(fact.name, RIGHT - amounts - FACT_GAP - names, y, words);
		write(fact.amount, RIGHT, y, { ...words, align: 'right', color: inks.text });
	}
}

/** `text`, or as much of it as `width` holds. */
function cutText(
	context: CanvasRenderingContext2D,
	inks: PictureInks,
	text: string,
	width: number,
	words: Words,
): string {
	if (measure(context, inks, text, words) <= width) return text;
	const letters = [...text];
	while (letters.length > 0) {
		letters.pop();
		const cut = `${letters.join('').trimEnd()}…`;
		if (measure(context, inks, cut, words) <= width) return cut;
	}
	return '';
}

function drawCurve(
	context: CanvasRenderingContext2D,
	write: Write,
	{ curve, marks, parts, peakName, tickName }: UsagePicture,
	inks: PictureInks,
	room: TrendRoom,
): void {
	const { height, top, width } = room;
	const words = { color: inks.muted, size: SIZES.axis };
	const shapes = curve(room);
	const { line, peak, ticks, whole, xs, ys } = shapes;
	context.lineWidth = 1;
	context.strokeStyle = inks.muted;
	for (const { amount, y } of [...ticks, { amount: null, y: height }]) {
		context.globalAlpha = amount === null ? 0.4 : 0.2;
		context.beginPath();
		context.moveTo(0, y);
		context.lineTo(width, y);
		context.stroke();
		context.globalAlpha = 1;
		if (amount !== null) write(tickName(amount), width + 16, y + SIZES.axis / 3, words);
	}
	drawLayers(context, shapes, inks, room);
	const [only, ...others] = parts;
	const color = only === undefined || others.length > 0 ? inks.line : inkOf(inks, only.color).color;
	const path = new Path2D(line);
	context.strokeStyle = color;
	context.lineCap = 'round';
	context.lineJoin = 'round';
	context.lineWidth = LINE_WIDTH;
	const stroke = (from: number, to: number, dashes: readonly number[]): void => {
		context.save();
		context.beginPath();
		context.rect(from, -top, to - from, height + 2 * top);
		context.clip();
		context.setLineDash([...dashes]);
		context.stroke(path);
		context.restore();
	};
	stroke(
		whole.from === 0 ? -LINE_WIDTH : whole.from,
		whole.to === width ? width + LINE_WIDTH : whole.to,
		[],
	);
	// A time that is not over leads there in dots.
	const dots = [1, 8] as const;
	if (whole.from > 0) stroke(-LINE_WIDTH, whole.from, dots);
	if (whole.to < width) stroke(whole.to, width + LINE_WIDTH, dots);
	const highest = peak === null ? null : (ys[peak] ?? null);
	if (peak !== null && highest !== null) {
		const x = xs[peak] ?? 0;
		context.beginPath();
		context.arc(x, highest, 7, 0, 2 * Math.PI);
		context.fillStyle = inks.ground;
		context.fill();
		context.beginPath();
		context.arc(x, highest, 5, 0, 2 * Math.PI);
		context.fillStyle = color;
		context.fill();
		write(peakName(peak), x, highest - 16, {
			align: anchorAt(x, width, 60),
			color: inks.text,
			size: SIZES.axis,
			weight: 600,
		});
	}
	for (const { index, text } of marks(shapes)) {
		const x = xs[index] ?? 0;
		write(text, x, height + 30, { ...words, align: anchorAt(x, width, 30) });
	}
}

function anchorAt(x: number, width: number, room: number): CanvasTextAlign {
	if (x < room) return 'left';
	return x > width - room ? 'right' : 'center';
}

function inkOf({ muted, parts }: PictureInks, color: UsageColor): PictureInk {
	return (color === 'rest' ? parts.at(-1) : parts[color]) ?? { color: muted, strength: 1 };
}

/** The parts below the line, each in its color, which fades towards the ground. */
function drawLayers(
	context: CanvasRenderingContext2D,
	{ layers }: TrendShapes,
	inks: PictureInks,
	{ height, top, width }: TrendRoom,
): void {
	const apart = document.createElement('canvas');
	apart.width = context.canvas.width;
	apart.height = context.canvas.height;
	const own = apart.getContext('2d');
	if (own === null) return;
	own.setTransform(context.getTransform());
	for (const { color, path } of layers) {
		const ink = inkOf(inks, color);
		own.fillStyle = ink.color;
		own.globalAlpha = ink.strength;
		own.fill(new Path2D(path));
	}
	const fade = own.createLinearGradient(0, top, 0, height);
	fade.addColorStop(0, 'black');
	fade.addColorStop(1, `rgb(0 0 0 / ${FADED})`);
	own.globalAlpha = 1;
	own.globalCompositeOperation = 'destination-in';
	own.fillStyle = fade;
	own.fillRect(0, 0, width, height);
	context.save();
	context.resetTransform();
	context.drawImage(apart, 0, 0);
	context.restore();
}

interface NamedPart extends PicturePart {
	readonly x: number;
	/** Where its amount stands. */
	readonly beside: number;
	readonly end: number;
}

interface Legend {
	readonly lines: readonly (readonly NamedPart[])[];
	/** Its size, 1 where one line holds it as it is. */
	readonly scale: number;
}

/**
 * What each color stands for: on one line within `width`, a little smaller where that makes room for
 * all, or on two lines, the first of them as wide as the picture.
 */
function legendOf(
	parts: readonly PicturePart[],
	width: number,
	widths: (part: PicturePart) => readonly number[],
): Legend {
	const place = (ends: readonly number[]): readonly NamedPart[][] => {
		const lines: NamedPart[][] = ends.map(() => []);
		let [at, x] = [0, 0];
		for (const part of parts) {
			const [name = 0, amount = 0] = widths(part);
			const whole = LEGEND.name + name + LEGEND.amount + amount;
			if (x + whole > (ends[at] ?? 0)) [at, x] = [at + 1, 0];
			const end = x + whole;
			lines[at]?.push({ ...part, beside: end - amount, end, x });
			x = end + LEGEND.next;
		}
		return lines;
	};
	const line = place([Infinity]);
	const scale = Math.min(1, width / (line[0]?.at(-1)?.end ?? width));
	return scale < LEAST_LEGEND
		? { lines: place([INSIDE, width]), scale: 1 }
		: { lines: line, scale };
}

function drawLegend(
	context: CanvasRenderingContext2D,
	write: Write,
	parts: readonly NamedPart[],
	inks: PictureInks,
): void {
	for (const { amount, beside, color, name, x } of parts) {
		context.fillStyle = inkOf(inks, color).color;
		context.beginPath();
		context.roundRect(x, -SWATCH, SWATCH, SWATCH, 3);
		context.fill();
		write(name, x + LEGEND.name, 0, { color: inks.muted, size: SIZES.facts });
		write(amount, beside, 0, { color: inks.text, size: SIZES.facts });
	}
}
