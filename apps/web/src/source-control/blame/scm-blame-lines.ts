import type { CodeEditorLineChange } from '../../code-editor';

/** How many lines one side of a change covers; an end of 0 stands for none. */
function lineCount(start: number, end: number): number {
	return end === 0 ? 0 : end - start + 1;
}

/** Whether one of the changes covers a line of the changed text. */
export function scmChangesHoldLine(
	changes: readonly CodeEditorLineChange[],
	line: number,
): boolean {
	return changes.some(
		({ modifiedEndLineNumber, modifiedStartLineNumber }) =>
			modifiedStartLineNumber <= line && line <= modifiedEndLineNumber,
	);
}

/** Where a line of the changed text, which no change covers, stands in the original. */
export function scmOriginalLine(changes: readonly CodeEditorLineChange[], line: number): number {
	let original = line;
	for (const change of changes) {
		const { modifiedEndLineNumber: end, modifiedStartLineNumber: start } = change;
		// Deleted lines stood below the line their change names.
		if (line < (end === 0 ? start + 1 : start)) break;
		original +=
			lineCount(change.originalStartLineNumber, change.originalEndLineNumber) -
			lineCount(start, end);
	}
	return original;
}
