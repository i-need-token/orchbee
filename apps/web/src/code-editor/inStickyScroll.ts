/**
 * Whether `target` is in the lines an editor keeps at its top, where Monaco shows a menu of its own
 * whose toggle changes nothing outside VS Code.
 */
export function inStickyScroll(target: Element): boolean {
	return target.closest('.sticky-widget') !== null;
}
