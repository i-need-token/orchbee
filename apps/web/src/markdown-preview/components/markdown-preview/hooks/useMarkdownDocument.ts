import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

import type { RenderMarkdown } from '../../../createMarkdownEngine';
import { readMarkdown, sameRun, type MarkdownRun } from '../utils/markdown-runs';
import { afterNextFrame } from '../utils/afterNextFrame';

interface MarkdownDocumentOptions {
	/** The element that holds what the document shows as. */
	readonly content: RefObject<HTMLElement | null>;
	/** Another one builds every element, and loads what they show, again. */
	readonly generation: number;
	readonly render: RenderMarkdown;
	/** The document's Markdown. */
	readonly text: string;
	/** Whether the person waits for a place the document does not show yet. */
	readonly waiting: RefObject<boolean>;
}

/** A run that shows, and the generation of the elements it shows as. */
export interface MarkdownShownRun extends MarkdownRun {
	readonly generation: number;
}

/** What a preview shows of its document. */
export interface MarkdownShown {
	/** Whether all of the text shows, and nothing of the text before it. */
	readonly complete: boolean;
	/** Whether the text has an image that the preview does not load. */
	readonly disabled: boolean;
	/** The source line after what shows: where the rest starts, or the line after the last. */
	readonly endLine: number;
	/** The text's runs that show, and after them those of the text before that still stand in. */
	readonly runs: readonly MarkdownShownRun[];
	/** The source line before which every element of the text shows. */
	readonly shownLine: number;
}

/** How far a text has shown, and what showed of the text before it. */
interface Progress {
	/** What showed of the text before, which stands in for the text's runs until they show. */
	readonly before: MarkdownShown | null;
	/** The text's runs, and whether it has an image that does not load; null until it is read. */
	readonly document: {
		readonly disabled: boolean;
		readonly linesFrom: readonly number[];
		readonly runs: readonly MarkdownShownRun[];
	} | null;
	readonly generation: number;
	/** The HTML that the text rendered to, until it is read; null until it renders. */
	readonly html: string | null;
	readonly lineCount: number;
	readonly render: RenderMarkdown;
	/** How many of the text's runs show. */
	readonly shown: number;
	/** How much the runs that show took to show, in elements. */
	readonly shownWeight: number;
	readonly text: string;
}

/** The longest text that shows as it changes, in characters; a longer one waits for the next frame. */
const AT_ONCE_CHARACTERS = 262_144;
/** How much of a text shows as it changes, in elements. */
const FIRST_WEIGHT = 400;
/**
 * How long the steps that show more of a text take after each frame, and while the person waits for
 * a place that does not show yet, which shows sooner as the page answers input a little later; and
 * the least time a step plans for. In ms.
 */
const STEP_MILLISECONDS = 12;
const WAITING_STEP_MILLISECONDS = 48;
/**
 * How much longer than planned the steps after a frame may take, showing runs, before the page rests
 * as long as they took: a document so long that laying it out again takes longer than a step would
 * otherwise leave the page no frame without one.
 */
const OVERRUN_FACTOR = 2;
const LEAST_STEP_MILLISECONDS = 4;
/** How many elements show in a millisecond, until steps have measured it, and the bounds of that. */
const FIRST_RATE = 8;
const LEAST_RATE = 1;
const MOST_RATE = 100;

const NOTHING: MarkdownShown = {
	complete: false,
	disabled: false,
	endLine: 0,
	runs: [],
	shownLine: 0,
};

function lineCountOf(text: string): number {
	let count = 1;
	for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1))
		count += 1;
	return count;
}

function shownOf({ before, document, lineCount, shown }: Progress): MarkdownShown {
	if (document === null)
		return before === null ? NOTHING : { ...before, complete: false, shownLine: 0 };
	const complete = shown >= document.runs.length;
	const shownLine = complete ? lineCount : (document.linesFrom[shown] ?? lineCount);
	const own = document.runs.slice(0, shown);
	const rest = complete || before === null ? [] : before.runs.slice(shown);
	return {
		complete,
		disabled: document.disabled,
		endLine: rest.length > 0 ? lineCount : shownLine,
		runs: rest.length > 0 ? [...own, ...rest] : own,
		shownLine,
	};
}

/**
 * Reads the HTML that a text rendered to. A run that shows the same as the one before it at its
 * place, in elements of the same generation, takes over that one's nodes, and with them its
 * elements; the runs from the start that do show.
 */
function read(progress: Progress, html: string): Progress {
	const { before, generation, lineCount } = progress;
	const kept = before?.runs ?? [];
	const { disabled, linesFrom, runs } = readMarkdown(html, lineCount);
	const shownRuns = runs.map((run, index): MarkdownShownRun => {
		const old = kept[index];
		const same = old !== undefined && old.generation === generation && sameRun(run, old);
		return { ...run, generation, nodes: same ? old.nodes : run.nodes };
	});
	let shown = 0;
	while (shown < shownRuns.length && shownRuns[shown]?.nodes === kept[shown]?.nodes) shown += 1;
	const document = { disabled, linesFrom, runs: shownRuns };
	return { ...progress, document, html: null, shown, shownWeight: 0 };
}

/**
 * The next step of showing a text: rendering it, reading what it rendered to, or showing about
 * `weight` more of it, at least one run, with the runs that kept their elements, which take nothing.
 */
function advance(progress: Progress, weight: number): Progress {
	const { before, document, html, render, text } = progress;
	if (document === null)
		return html === null ? { ...progress, html: render(text) } : read(progress, html);
	const kept = before?.runs ?? [];
	let { shown, shownWeight } = progress;
	const until = shownWeight + weight;
	for (let run = document.runs[shown]; run !== undefined; run = document.runs[shown]) {
		const free = run.nodes === kept[shown]?.nodes;
		if (!free && shownWeight >= until && shown > progress.shown) break;
		if (!free) shownWeight += run.weight;
		shown += 1;
	}
	const complete = shown >= document.runs.length;
	return { ...progress, before: complete ? null : before, shown, shownWeight };
}

/** Starts to show a text: at once while it is short, else after the next frame. */
function begin(
	render: RenderMarkdown,
	text: string,
	generation: number,
	previous: Progress | null,
): Progress {
	const progress: Progress = {
		before: previous === null ? null : shownOf(previous),
		document: null,
		generation,
		html: null,
		lineCount: lineCountOf(text),
		render,
		shown: 0,
		shownWeight: 0,
		text,
	};
	if (text.length > AT_ONCE_CHARACTERS) return progress;
	return advance(advance(advance(progress, 0), 0), FIRST_WEIGHT);
}

function isComplete({ document, shown }: Progress): boolean {
	return document !== null && shown >= document.runs.length;
}

/**
 * Shows a document by runs: as much as shows in an instant at once, and the rest a step after each
 * frame, which leaves the page time to answer input and draw. As the text changes, the runs that did
 * not change keep their elements, and until the others show, those of the text before stand in.
 */
export function useMarkdownDocument({
	content,
	generation,
	render,
	text,
	waiting,
}: MarkdownDocumentOptions): MarkdownShown {
	const [progress, setProgress] = useState(() => begin(render, text, generation, null));
	let current = progress;
	if (progress.text !== text || progress.render !== render || progress.generation !== generation) {
		current = begin(render, text, generation, progress);
		setProgress(current);
	}
	const shown = useMemo(() => shownOf(current), [current]);
	/** How many elements show in a millisecond, as the steps so far measured it. */
	const rate = useRef(FIRST_RATE);
	const { complete } = shown;
	useEffect(() => {
		if (complete) return undefined;
		let cancel = (): void => undefined;
		const work = (): void => {
			const longest = waiting.current ? WAITING_STEP_MILLISECONDS : STEP_MILLISECONDS;
			const began = performance.now();
			const end = began + longest;
			let done = false;
			let showed = false;
			do {
				const budget = Math.min(
					Math.max(end - performance.now(), LEAST_STEP_MILLISECONDS),
					longest,
				);
				const started = performance.now();
				let added = 0;
				flushSync(() =>
					setProgress((latest) => {
						const next = advance(latest, rate.current * budget);
						added = next.shownWeight - latest.shownWeight;
						done = isComplete(next);
						return next;
					}),
				);
				// Lays out what the step showed, which the step's time takes in.
				content.current?.getBoundingClientRect();
				const spent = performance.now() - started;
				showed ||= added > 0;
				if (added > 0 && spent > 1) {
					const measured = Math.min(Math.max(added / spent, LEAST_RATE), MOST_RATE);
					rate.current = (rate.current + measured) / 2;
				}
			} while (!done && end - performance.now() >= LEAST_STEP_MILLISECONDS);
			if (done) return;
			const took = performance.now() - began;
			cancel = afterNextFrame(work, showed && took > longest * OVERRUN_FACTOR ? took : 0);
		};
		cancel = afterNextFrame(work);
		return () => cancel();
	}, [complete, content, waiting]);
	return shown;
}
