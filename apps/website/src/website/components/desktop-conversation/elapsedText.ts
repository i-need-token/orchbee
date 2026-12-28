/** How long something has gone on, as the product writes it at the end of a line: `18s` or `2m 5s`. The
 * space does not break, since a figure's track parts its entries by spaces. */
export function elapsedText(seconds: number): string {
	return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m\u00A0${seconds % 60}s`;
}
