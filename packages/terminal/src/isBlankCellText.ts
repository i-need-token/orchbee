/** Whether a cell shows no text of its own. */
export function isBlankCellText(text: string): boolean {
	return text === '' || text === ' ';
}
