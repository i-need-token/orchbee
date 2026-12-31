import type { ChartRoom, ChartShapes } from '../../../model/chart-shapes';
import type { UsageColor, UsageHue } from '../../../model/usage-colors';
import { amountParts } from '../../../utils/usage-format';
import {
	beginPicture,
	cutText,
	INSIDE,
	LAST_LINE,
	measure,
	NAME_SIZE,
	PICTURE,
	type PictureInks,
	RIGHT,
	signPicture,
	type Write,
} from './picture-frame';

/** Everything the picture says, written out. */
export interface UsagePicture {
	readonly amount: string;
	/** What the amount counts, beside it. */
	readonly what: string;
	/** The time, and what the numbers are narrowed to. */
	readonly about: string;
	/** The other numbers of that time. */
	readonly facts: readonly PictureFact[];
	/** What the chart is divided into, the most important first. */
	readonly parts: readonly PicturePart[];
	/** The chart as it fits into a room. */
	readonly chart: (room: ChartRoom) => ChartShapes;
	/** What it is drawn in: every color its parts have, and that of its curve. */
	readonly colors: readonly UsageColor[];
	readonly lineHue: UsageHue | undefined;
	/** What stands below the chart, each by the place of its unit. */
	readonly marks: (
		shapes: ChartShapes,
	) => readonly { readonly index: number; readonly words: string }[];
	/** What the highest unit, by its place, comes to. */
	readonly peakName: (unit: number) => string;
}

interface PictureFact {
	readonly amount: string;
	readonly name: string;
}

interface PicturePart {
	readonly color: UsageColor;
	readonly name: string;
	/** How much of the whole it is. */
	readonly share: string;
}

const CHART = { bottom: 640, room: 48, top: 268 } as const;
const LINES = { about: 98, amount: 228, fact: 40, facts: 108 } as const;
const LEGEND = { line: 38, name: 25, next: 32, share: 9 } as const;
/** How small the names get to stay on one line. */
const LEAST_LEGEND = 0.85;
const SIZES = { amount: 144, axis: 20, facts: NAME_SIZE, lead: 26, unit: 68 } as const;
const AMOUNT_TRACKING = -5;
const FACT_GAP = 44;
const SWATCH = 15;
const LINE_WIDTH = 3;
/** What shows of the ground between two parts below a curve, and how light those are. */
const AREA = { opacity: 0.22, seam: 2 } as const;
/** How far above the peak its amount stands: over the dot of a curve, on a bar, or over a line. */
const ABOVE = { curve: 18, reach: 15, unit: 11 } as const;

/** Draws the picture as large as `canvas` is: the same picture in every size. */
export function drawPicture(
	canvas: HTMLCanvasElement,
	picture: UsagePicture,
	inks: PictureInks,
): void {
	const begun = beginPicture(canvas, inks);
	if (begun === null) return;
	const { context, write } = begun;
	writeHead(context, write, picture, inks);
	const beside = INSIDE - signPicture(context, write, inks) - 2 * LEGEND.next;
	const legend = legendOf(picture.parts, beside, ({ name, share }) =>
		[name, share].map((text) =>
			measure(context, inks, text, { color: inks.text, size: SIZES.facts }),
		),
	);
	const above = (legend.lines.length - 1) * LEGEND.line;
	// Thin lines stay sharp only where the chart begins with a whole pixel.
	const ratio = canvas.width / PICTURE.width;
	const onScreen = (value: number): number => Math.round(value * ratio) / ratio;
	context.save();
	context.translate(onScreen(PICTURE.margin), onScreen(CHART.top));
	drawChart(context, write, picture, inks, {
		height: onScreen(CHART.bottom - CHART.top - above),
		ratio,
		top: CHART.room,
		width: INSIDE,
	});
	context.restore();
	for (const [index, line] of legend.lines.entries()) {
		context.save();
		context.translate(PICTURE.margin, LAST_LINE - above + index * LEGEND.line);
		context.scale(legend.scale, legend.scale);
		drawLegend(context, write, line, inks);
		context.restore();
	}
}

function writeHead(
	context: CanvasRenderingContext2D,
	write: Write,
	{ about, amount, facts, what }: UsagePicture,
	inks: PictureInks,
): void {
	const lead = { color: inks.muted, size: SIZES.lead };
	const { digits, unit } = amountParts(amount);
	const large = { color: inks.text, tracking: AMOUNT_TRACKING, weight: 500 };
	write(cutText(context, inks, about, INSIDE / 2, lead), PICTURE.margin, LINES.about, lead);
	let x = PICTURE.margin - 6;
	x += write(digits, x, LINES.amount, { ...large, size: SIZES.amount });
	x += write(unit, x + 10, LINES.amount, { ...large, size: SIZES.unit, tracking: 0 }) + 10;
	write(what, x + 14, LINES.amount, lead);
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

function drawChart(
	context: CanvasRenderingContext2D,
	write: Write,
	{ chart, marks, peakName }: UsagePicture,
	inks: PictureInks,
	room: ChartRoom,
): void {
	const { height, top, width } = room;
	const shapes = chart(room);
	const { centers, curve, layers, peak } = shapes;
	const across = (from: number, to: number, y: number, strength: number): void => {
		context.globalAlpha = strength;
		context.lineWidth = 1;
		context.strokeStyle = inks.muted;
		context.beginPath();
		context.moveTo(from, y);
		context.lineTo(to, y);
		context.stroke();
		context.globalAlpha = 1;
	};
	for (const { color, path } of layers) {
		const part = new Path2D(path);
		context.fillStyle = inkOf(inks, color);
		context.globalAlpha = curve === null ? 1 : AREA.opacity;
		context.fill(part);
		context.globalAlpha = 1;
		if (curve === null) continue;
		context.lineWidth = AREA.seam;
		context.strokeStyle = inks.ground;
		context.stroke(part);
	}
	across(0, width, height + 0.5, 0.35);
	if (curve !== null) {
		const { line, whole } = curve;
		const path = new Path2D(line);
		context.strokeStyle = inks.line;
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
	}
	const words = { color: inks.muted, size: SIZES.axis };
	if (peak !== null) {
		const { reach, unit, x, y } = peak;
		if (curve !== null) {
			for (const [radius, ink] of [
				[7, inks.ground],
				[5, inks.line],
			] as const) {
				context.beginPath();
				context.arc(x, y, radius, 0, 2 * Math.PI);
				context.fillStyle = ink;
				context.fill();
			}
		}
		if (reach !== null) across(reach.from, reach.to, Math.round(y) - 7.5, 0.6);
		const over = ABOVE[curve === null ? (reach === null ? 'unit' : 'reach') : 'curve'];
		write(peakName(unit), x, y - over, {
			...words,
			align: anchorAt(x, width, 60),
			color: inks.text,
		});
	}
	for (const { index, words: text } of marks(shapes)) {
		const x = centers[index] ?? 0;
		write(text, x, height + 34, { ...words, align: anchorAt(x, width, 30) });
	}
}

function anchorAt(x: number, width: number, room: number): CanvasTextAlign {
	if (x < room) return 'left';
	return x > width - room ? 'right' : 'center';
}

function inkOf({ muted, parts }: PictureInks, { part }: UsageColor): string {
	return parts.get(String(part)) ?? muted;
}

interface NamedPart extends PicturePart {
	readonly x: number;
	/** Where its share stands. */
	readonly shareAt: number;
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
			const [name = 0, share = 0] = widths(part);
			const whole = LEGEND.name + name + LEGEND.share + share;
			if (x + whole > (ends[at] ?? 0)) [at, x] = [at + 1, 0];
			const end = x + whole;
			lines[at]?.push({ ...part, end, shareAt: end - share, x });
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
	for (const { color, name, share, shareAt, x } of parts) {
		context.fillStyle = inkOf(inks, color);
		context.beginPath();
		context.roundRect(x, -SWATCH, SWATCH, SWATCH, 3);
		context.fill();
		write(name, x + LEGEND.name, 0, { color: inks.text, size: SIZES.facts });
		write(share, shareAt, 0, { color: inks.muted, size: SIZES.facts });
	}
}
