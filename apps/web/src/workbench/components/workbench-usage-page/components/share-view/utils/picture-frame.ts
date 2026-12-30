import { PRODUCT_MARK } from '../../../../../utils/product-mark';

/** The colors and the typeface of the theme the picture is in. */
export interface PictureInks {
	/** What parts the product's mark from the ground. */
	readonly edge: string;
	readonly font: string;
	/** The tones of each Agent's gauges by their names, and under no name those of a legend. */
	readonly gauges: ReadonlyMap<string, ReadonlyMap<string, string>>;
	readonly ground: string;
	readonly line: string;
	readonly muted: string;
	/** The color of each part of the chart, by the name of its place. */
	readonly parts: ReadonlyMap<string, string>;
	/** The share of an allowance of which little is left. */
	readonly scarce: string;
	readonly text: string;
}

export interface Words {
	readonly align?: CanvasTextAlign;
	readonly color: string;
	readonly size: number;
	readonly tracking?: number;
	readonly weight?: number;
}

/** The picture's own measure, and how many pixels it has for each once it leaves the page. */
export const PICTURE = { height: 800, margin: 72, scale: 2, width: 1_200 } as const;
export const INSIDE = PICTURE.width - 2 * PICTURE.margin;
export const RIGHT =
	PICTURE.margin + INSIDE; /** The line that the product's name stands on, at the picture's foot. */
export const LAST_LINE = 728;
export const NAME_SIZE = 22;
const NAME = 'Orchbee';
/** The product's mark before its name, and how far below the name's line it reaches. */
const MARK = { below: 6, gap: 10, size: 28 } as const;

/** Makes the next words look like `words` and says how wide `text` gets. */
export function measure(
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

export type Write = (text: string, x: number, y: number, words: Words) => number;

/** Lays the picture's ground in the size of `canvas`, and gives what writes on it. */
export function beginPicture(
	canvas: HTMLCanvasElement,
	inks: PictureInks,
): { readonly context: CanvasRenderingContext2D; readonly write: Write } | null {
	const context = canvas.getContext('2d');
	if (context === null) return null;
	const scale = canvas.width / PICTURE.width;
	context.setTransform(scale, 0, 0, scale, 0, 0);
	context.fillStyle = inks.ground;
	context.fillRect(0, 0, PICTURE.width, PICTURE.height);
	return {
		context,
		write: (text, x, y, words) => {
			const width = measure(context, inks, text, words);
			context.fillText(text, x, y);
			return width;
		},
	};
}

/** Writes the product's name with its mark at the end of the last line, and says how wide that is. */
export function signPicture(
	context: CanvasRenderingContext2D,
	write: Write,
	inks: PictureInks,
): number {
	const words = { align: 'right', color: inks.text, size: NAME_SIZE, weight: 500 } as const;
	const width = write(NAME, RIGHT, LAST_LINE, words) + MARK.gap + MARK.size;
	context.save();
	context.translate(RIGHT - width, LAST_LINE + MARK.below - MARK.size);
	context.scale(MARK.size / PRODUCT_MARK.size, MARK.size / PRODUCT_MARK.size);
	for (const { d, fill } of PRODUCT_MARK.shapes) {
		context.fillStyle = fill;
		context.fill(new Path2D(d), 'evenodd');
	}
	context.lineWidth = PRODUCT_MARK.size / MARK.size;
	context.strokeStyle = inks.edge;
	context.stroke(new Path2D(PRODUCT_MARK.shapes[0].d));
	context.restore();
	return width;
}

/** `text`, or as much of it as `width` holds. */
export function cutText(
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
