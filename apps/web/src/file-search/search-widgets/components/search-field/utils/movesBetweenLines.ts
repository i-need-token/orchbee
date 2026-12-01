import type { SearchBoxElement } from '../../../search-box-element';

/**
 * Whether Up or Down still moves the cursor within a box's lines, as VS Code's search widgets leave
 * them to a text of several lines, wrapped ones too, until the cursor is at its start or its end.
 */
export function movesBetweenLines(box: SearchBoxElement, up: boolean): boolean {
	const { selectionEnd, selectionStart, value } = box;
	if (selectionStart === null || selectionEnd === null) return false;
	const lines = box.clientHeight / Number.parseFloat(getComputedStyle(box).lineHeight);
	if (!value.includes('\n') && !(lines >= 2)) return false;
	return up ? selectionStart > 0 : selectionEnd < value.length;
}
