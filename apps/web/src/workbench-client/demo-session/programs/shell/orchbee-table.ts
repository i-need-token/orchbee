import { demoTextWidth } from '../../screen';

/**
 * One row of a table as the real `orchbee` command prints it in text: each cell but the last filled
 * out to its column's width, two spaces apart.
 */
export function orchbeeTableRow(cells: readonly string[], widths: readonly number[]): string {
	return cells
		.map((text, index) =>
			index === cells.length - 1
				? text
				: `${text}${' '.repeat(Math.max(0, (widths[index] ?? 0) - demoTextWidth(text)))}`,
		)
		.join('  ');
}

/** `text` cut to `width` cells, its last cell an ellipsis where it did not fit, as a table cuts it. */
export function orchbeeTableCell(text: string, width: number): string {
	if (demoTextWidth(text) <= width) return text;
	if (width === 0) return '';
	let cut = '';
	let used = 0;
	for (const character of text) {
		const characterWidth = demoTextWidth(character);
		if (used + characterWidth > width - 1) break;
		cut += character;
		used += characterWidth;
	}
	return `${cut}…`;
}

/** A label as the command quotes it in a table, cut to `width` cells with the ellipsis inside its quotes. */
export function orchbeeTableLabel(label: string, width: number): string {
	if (width === 0) return '';
	if (demoTextWidth(label) <= width - 2) return `"${label}"`;
	return width < 3 ? '…' : `"${orchbeeTableCell(label, width - 2)}"`;
}
