/**
 * Gives what a page shows outside a terminal of what a terminal's programs draw, as an Agent's status
 * line, the colors those have in one: `palette`, ANSI colors 0 through 15 as 0xRRGGBB, on `style`, the
 * page's root element's.
 */
export function showTerminalPalette(
	style: Pick<CSSStyleDeclaration, 'setProperty'>,
	palette: readonly number[],
): void {
	palette.forEach((color, index) => {
		style.setProperty(
			`--ob-comp-workbench-terminal-ansi-${String(index)}`,
			`#${color.toString(16).padStart(6, '0')}`,
		);
	});
}
