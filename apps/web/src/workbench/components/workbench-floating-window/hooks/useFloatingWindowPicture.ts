import * as React from 'react';

import {
	placeFloatingWindowPicture,
	type FloatingWindowPart,
} from '../utils/placeFloatingWindowPicture';

interface UseFloatingWindowPictureOptions {
	readonly active: boolean;
	/** What picture-in-picture shows its content in. */
	readonly body: HTMLElement | null;
	/** How far down its rows the shown terminal's text ends, from 0 to 1; null while not known. */
	readonly lastLine: number | null;
	/**
	 * What of the content picture-in-picture shows: one Panel of the shown Tab, or the view that this
	 * Client's own views show. Null while there is nothing to show.
	 */
	readonly shows: { readonly panelId: string } | { readonly view: HTMLElement } | null;
	/** The content, which keeps the size it has in the large window. */
	readonly stage: HTMLElement | null;
}

/** The Tab that shows, which stays over the next one until that one is ready. */
const SHOWN_TABS = [
	'[data-presentation-mode="retained"]',
	'[data-presentation-mode="active"]',
	'[data-presentation-mode="incoming"]',
];
const CONVERSATION = '[data-slot="workbench-panel-conversation"]';
const TERMINAL = '[data-slot="workbench-terminal-viewport"][data-terminal-displayed]';
const PAGE = '[data-slot="workbench-panel-page-slot"]';
const BODY = '[data-slot="workbench-panel-body"]';
/** A file's view in a Panel, above its info row. */
const FILE_VIEW = '[data-slot="file-overlay-panel-content"]';
/** A file's image, which shows whole. */
const FILE_IMAGE = '[data-slot="image-preview"]';
/** A file shown as a page, a document or a video, which shows across its whole width. */
const FILE_PAGE = '[data-slot="file-tab-page-place"]';

interface Part extends FloatingWindowPart {
	readonly element: HTMLElement;
	/** The file's view the part is of, which changes what it shows as its file loads; null for none. */
	readonly file: Element | null;
}

/** Whether an element takes up room, as one that shows does. */
function takesRoom(element: Element | null): element is HTMLElement {
	return element instanceof HTMLElement && element.offsetHeight > 0 && element.offsetWidth > 0;
}

/** Where an element lies in `stage`, which holds it, whatever either is drawn at. */
function placeIn(
	stage: HTMLElement,
	element: HTMLElement,
): Pick<FloatingWindowPart, 'left' | 'top'> {
	let left = 0;
	let top = 0;
	let at = element;
	while (at !== stage) {
		left += at.offsetLeft;
		top += at.offsetTop;
		const parent = at.offsetParent;
		if (!(parent instanceof HTMLElement)) break;
		if (parent !== stage) {
			left += parent.clientLeft;
			top += parent.clientTop;
		}
		at = parent;
	}
	return { left, top };
}

/** The part `element` is of `stage`, shown as `fit` says and at least down to `end`. */
function partOf(
	stage: HTMLElement,
	element: HTMLElement,
	fit: FloatingWindowPart['fit'],
	end: number,
	file: Element | null = null,
): Part {
	return {
		...placeIn(stage, element),
		element,
		end,
		file,
		fit,
		height: element.offsetHeight,
		width: element.offsetWidth,
	};
}

/**
 * What a file's `view` shows, from its top: its image whole, its page across, or its text. Null
 * while it shows nothing.
 */
function findFilePart(stage: HTMLElement, view: Element): Part | null {
	const image = view.querySelector(FILE_IMAGE);
	if (takesRoom(image)) return partOf(stage, image, 'whole', 0, view);
	const page = view.querySelector(FILE_PAGE);
	if (takesRoom(page)) return partOf(stage, page, 'width', 0, view);
	return takesRoom(view) ? partOf(stage, view, 'text', 0, view) : null;
}

/**
 * What the shown Tab shows of a Panel below its bars: an Agent's conversation down to its foot, a
 * terminal down to where its text ends, or a page or a file from its top. Null while the Tab does not
 * show the Panel yet.
 */
function findPart(stage: HTMLElement, panelId: string, lastLine: number | null): Part | null {
	const tab = SHOWN_TABS.map((selector) => stage.querySelector(selector)).find(
		(each) => each !== null,
	);
	const panel = tab?.querySelector(
		`[data-slot="workbench-panel"][data-panel-id="${CSS.escape(panelId)}"]`,
	);
	const find = (selector: string): Element | null => panel?.querySelector(selector) ?? null;
	const conversation = find(CONVERSATION);
	const terminal = conversation === null ? find(TERMINAL) : null;
	const page = find(PAGE);
	const shown = conversation ?? terminal ?? page;
	const file = shown === null ? find(FILE_VIEW) : null;
	if (file !== null) return findFilePart(stage, file);
	const element = shown ?? find(BODY);
	if (!takesRoom(element)) return null;
	let end = conversation === null ? 0 : 1;
	if (terminal !== null) end = lastLine ?? 0;
	return partOf(stage, element, page === null ? 'text' : 'width', end);
}

/**
 * Draws `stage` into `body` as a picture of what it `shows` while `active`, and follows their sizes.
 * The stage keeps the size it has in the large window, so nothing in it lays out as the window
 * shrinks or grows.
 */
export function useFloatingWindowPicture({
	active,
	body,
	lastLine,
	shows,
	stage,
}: UseFloatingWindowPictureOptions): void {
	const panelId = shows !== null && 'panelId' in shows ? shows.panelId : null;
	const view = shows !== null && 'view' in shows ? shows.view : null;
	React.useLayoutEffect(() => {
		if (!active || body === null || stage === null) return undefined;
		if (panelId === null && view === null) return undefined;
		let observed: HTMLElement | null = null;
		let file: Element | null = null;
		const sizes = new ResizeObserver(() => place());
		// A file's view shows its text, its image or its page as the file loads, and as its tab changes.
		const fileChanges = new MutationObserver(() => place());
		const find = (): Part | null => {
			if (panelId !== null) return findPart(stage, panelId, lastLine);
			return view !== null && stage.contains(view) ? findFilePart(stage, view) : null;
		};
		const place = (): void => {
			const part = find();
			if (part === null) return;
			if (part.element !== observed) {
				if (observed !== null) sizes.unobserve(observed);
				observed = part.element;
				sizes.observe(observed);
			}
			if (part.file !== file) {
				fileChanges.disconnect();
				({ file } = part);
				if (file !== null) fileChanges.observe(file, { childList: true, subtree: true });
			}
			const { blockStart, inlineStart, scale } = placeFloatingWindowPicture(part, {
				height: body.clientHeight,
				width: body.clientWidth,
			});
			const clip = [
				part.top,
				stage.offsetWidth - part.left - part.width,
				stage.offsetHeight - part.top - part.height,
				part.left,
			];
			const { style } = stage;
			style.setProperty(
				'--ob-comp-workbench-floating-window-picture-block-start',
				`${blockStart}px`,
			);
			style.setProperty(
				'--ob-comp-workbench-floating-window-picture-clip',
				clip.map((side) => `${Math.max(0, side)}px`).join(' '),
			);
			style.setProperty(
				'--ob-comp-workbench-floating-window-picture-inline-start',
				`${inlineStart}px`,
			);
			style.setProperty('--ob-comp-workbench-floating-window-picture-scale', String(scale));
		};
		place();
		sizes.observe(body);
		sizes.observe(stage);
		// The next Tab takes the place of the shown one once it is ready.
		const tabs = new MutationObserver(place);
		tabs.observe(stage, {
			attributeFilter: ['data-presentation-mode'],
			attributes: true,
			subtree: true,
		});
		return () => {
			sizes.disconnect();
			fileChanges.disconnect();
			tabs.disconnect();
		};
	}, [active, body, lastLine, panelId, stage, view]);
}
