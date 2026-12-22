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
	/** The Panel picture-in-picture shows. */
	readonly panelId: string | null;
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

/**
 * What the shown Tab shows of a Panel below its bars: an Agent's conversation down to its foot, a
 * terminal down to where its text ends, or a page or a file from its top. Null while the Tab does not
 * show the Panel yet.
 */
function findPart(
	stage: HTMLElement,
	panelId: string,
	lastLine: number | null,
): (FloatingWindowPart & { readonly element: HTMLElement }) | null {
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
	const element = conversation ?? terminal ?? page ?? find(BODY);
	if (!(element instanceof HTMLElement)) return null;
	if (element.offsetHeight === 0 || element.offsetWidth === 0) return null;
	let end = conversation === null ? 0 : 1;
	if (terminal !== null) end = lastLine ?? 0;
	return {
		...placeIn(stage, element),
		element,
		end,
		height: element.offsetHeight,
		text: page === null,
		width: element.offsetWidth,
	};
}

/** Draws `stage` into `body` as a picture of one Panel while `active`, and follows their sizes. */
export function useFloatingWindowPicture({
	active,
	body,
	lastLine,
	panelId,
	stage,
}: UseFloatingWindowPictureOptions): void {
	React.useLayoutEffect(() => {
		if (!active || body === null || panelId === null || stage === null) return undefined;
		let observed: HTMLElement | null = null;
		const sizes = new ResizeObserver(() => place());
		const place = (): void => {
			const part = findPart(stage, panelId, lastLine);
			if (part === null) return;
			if (part.element !== observed) {
				if (observed !== null) sizes.unobserve(observed);
				observed = part.element;
				sizes.observe(observed);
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
			tabs.disconnect();
		};
	}, [active, body, lastLine, panelId, stage]);
}
