import type { DustBox } from '../dust/dust-types';

/** The boxes of the lines of text that show of `view` within `place`, in the order they are read. */
export function linesInSight(view: Element, place: DOMRectReadOnly): readonly DustBox[] {
	const lines: DustBox[] = [];
	const texts = view.ownerDocument.createTreeWalker(view, NodeFilter.SHOW_TEXT);
	const range = view.ownerDocument.createRange();
	for (let text = texts.nextNode(); text !== null; text = texts.nextNode()) {
		const shows =
			text.textContent?.trim() !== '' &&
			text.parentElement?.checkVisibility({ opacityProperty: true, visibilityProperty: true });
		if (shows !== true) continue;
		range.selectNodeContents(text);
		for (const { bottom, height, left, right, top, width } of range.getClientRects()) {
			const inside =
				width >= 2 &&
				bottom > place.top &&
				top < place.bottom &&
				right > place.left &&
				left < place.right;
			if (inside) lines.push({ height, left: left - place.left, top: top - place.top, width });
		}
	}
	return lines.sort((first, second) => first.top - second.top || first.left - second.left);
}
