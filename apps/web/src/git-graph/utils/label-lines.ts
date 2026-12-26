import type { GraphLabel } from '../model/graphReferences';

/** A label on a line of its commit's row. */
interface LaidLabel {
	/** Whether its whole name is longer than a line, which then shows what it has room for. */
	readonly cut: boolean;
	readonly label: GraphLabel;
	/** In pixels. */
	readonly width: number;
}

/** How a commit's labels stand in its row. */
export interface LaidLabels {
	/** What follows them where they would take too many lines; null where they all have room. */
	readonly end: {
		/** The ones left out, for which a count stands; none once someone asked for them all. */
		readonly leftOut: readonly GraphLabel[];
		/** The line it stands on, behind the labels of that. */
		readonly line: number;
	} | null;
	/** The labels of each line, which may have none. The message stands on the last one. */
	readonly lines: readonly (readonly LaidLabel[])[];
}

interface LabelsRequest {
	readonly labels: readonly GraphLabel[];
	/** What a row that shows them all because someone asked offers, to show a few again. */
	readonly less: string;
	/** The width of a line, in pixels. */
	readonly room: number;
	/** How wide a text is in a label's font, in pixels. */
	readonly textWidth: (text: string) => number;
	/** Whether someone asked for all of them, however many lines they take. */
	readonly whole: boolean;
}

/** What a label takes beside its names, in pixels: its icon's column and the room after them. */
const LABEL_EXTRA = 24;
/** What a remote takes beside its name: the space before it. */
const REMOTE_EXTRA = 6;
/** What the count of the labels left out takes beside its text: the room at both ends of its pill. */
const COUNT_EXTRA = 12;
/** The space between what stands on a line. */
const GAP = 6;
/** How much of its line the message keeps, and which part of a short one. */
const MESSAGE = 140;
const MESSAGE_PART = 0.4;
/**
 * How many lines a row takes before it leaves labels out, and how many lines of them it shows then. A
 * dozen usual names stand in a narrow window without it.
 */
const MOST_LINES = 8;
const FEW_LINES = 3;

/** A row without a label. */
export const NO_LABELS: LaidLabels = { end: null, lines: [[]] };

function laidLabel(label: GraphLabel, { room, textWidth }: LabelsRequest): LaidLabel {
	const { reference, remotes } = label;
	const { short } = reference;
	const beside = remotes.reduce(
		(sum, { remote }) => sum + REMOTE_EXTRA + textWidth(remote ?? ''),
		LABEL_EXTRA,
	);
	const width = beside + textWidth(short);
	if (width <= room) return { cut: false, label, width };
	const leaf = short.slice(short.lastIndexOf('/') + 1);
	return { cut: true, label, width: Math.min(room, beside + textWidth(`…/${leaf}`)) };
}

/** What a line's labels leave of it. */
function leftOf(line: readonly LaidLabel[], room: number): number {
	return line.reduce((left, { width }) => left - width - GAP, room);
}

/**
 * Lays a commit's labels out in lines as text flows, each with its whole name, and the message behind
 * them, on a line of its own where the last label leaves it too little room. A row leaves labels out
 * only where they would take many lines, and then shows a few of those: a count never stands for what
 * one more line would have shown.
 */
export function layLabels(request: LabelsRequest): LaidLabels {
	const { labels, less, room, textWidth, whole } = request;
	if (labels.length === 0) return NO_LABELS;
	const message = Math.min(MESSAGE, room * MESSAGE_PART);
	const lines: LaidLabel[][] = [];
	let left = 0;
	for (const label of labels) {
		const laid = laidLabel(label, request);
		const line = lines.at(-1);
		if (line === undefined || left < laid.width) {
			lines.push([laid]);
			left = room;
		} else line.push(laid);
		left -= laid.width + GAP;
	}
	const all = left < message ? [...lines, []] : lines;
	if (all.length <= MOST_LINES) return { end: null, lines: all };
	if (whole) {
		if (left < textWidth(less) + COUNT_EXTRA) lines.push([]);
		return { end: { leftOut: [], line: lines.length - 1 }, lines: [...lines, []] };
	}
	const few = lines.slice(0, FEW_LINES);
	const last = few.at(-1) ?? [];
	const count = textWidth(`+${labels.length}`) + COUNT_EXTRA;
	while (last.length > 0 && leftOf(last, room) < count) last.pop();
	const beside = leftOf(last, room) - count - GAP;
	return {
		end: { leftOut: labels.slice(few.flat().length), line: few.length - 1 },
		lines: beside < message ? [...few, []] : few,
	};
}
