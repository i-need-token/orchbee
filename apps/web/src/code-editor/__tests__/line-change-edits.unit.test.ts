import { describe, expect, it } from 'vitest';

import {
	revertSelectedRanges,
	stageSelectedRanges,
	unstageSelectedRanges,
} from '../line-change-edits';

/** A change of the original's lines into the modified's, an end of 0 for an empty side. */
function change(original: readonly [number, number], modified: readonly [number, number]) {
	return {
		modifiedEndLineNumber: modified[1],
		modifiedStartLineNumber: modified[0],
		originalEndLineNumber: original[1],
		originalStartLineNumber: original[0],
	};
}

/** A selection from a line's start to another's first column, or the cursor at a line's start. */
function lines(startLineNumber: number, endLineNumber = startLineNumber) {
	return { endColumn: 1, endLineNumber, startColumn: 1, startLineNumber };
}

const TWO_LINES = {
	changes: [change([2, 2], [2, 2]), change([4, 4], [4, 4])],
	modified: 'a\nB\nc\nD\n',
	original: 'a\nb\nc\nd\n',
};

describe('line change edits', () => {
	it('stages, unstages and reverts only what the selections touch', () => {
		expect(stageSelectedRanges(TWO_LINES, [lines(2)])).toBe('a\nB\nc\nd\n');
		expect(unstageSelectedRanges(TWO_LINES, [lines(2)])).toBe('a\nb\nc\nD\n');
		expect(revertSelectedRanges(TWO_LINES, [lines(2)])).toBe('a\nb\nc\nD\n');
		expect(stageSelectedRanges(TWO_LINES, [lines(2), lines(4)])).toBe(TWO_LINES.modified);
		expect(stageSelectedRanges(TWO_LINES, [lines(3)])).toBeNull();
		expect(unstageSelectedRanges(TWO_LINES, [lines(3)])).toBeNull();
		expect(revertSelectedRanges(TWO_LINES, [lines(3)])).toBeNull();
	});

	it('takes part of a block line by line where both sides have as many lines', () => {
		const block = {
			changes: [change([1, 3], [1, 3])],
			modified: 'A\nB\nC\n',
			original: 'a\nb\nc\n',
		};
		expect(stageSelectedRanges(block, [lines(2)])).toBe('a\nB\nc\n');
		expect(unstageSelectedRanges(block, [lines(2)])).toBe('A\nb\nC\n');
		// Reverting undoes the whole block.
		expect(revertSelectedRanges(block, [lines(2)])).toBe(block.original);
	});

	it('keeps the line breaks right around blocks at the end of the file', () => {
		const added = { changes: [change([2, 0], [3, 3])], modified: 'a\nb\nc', original: 'a\nb' };
		expect(stageSelectedRanges(added, [lines(3)])).toBe(added.modified);
		expect(unstageSelectedRanges(added, [lines(3)])).toBe(added.original);
		expect(revertSelectedRanges(added, [lines(3)])).toBe(added.original);
		const removed = {
			changes: [change([3, 3], [2, 0])],
			modified: 'a\r\nb',
			original: 'a\r\nb\r\nc',
		};
		expect(stageSelectedRanges(removed, [lines(2)])).toBe(removed.modified);
		expect(unstageSelectedRanges(removed, [lines(2)])).toBe(removed.original);
		// A deletion at the end is where its line break was, which only the last line's end meets.
		expect(revertSelectedRanges(removed, [lines(2)])).toBeNull();
		expect(revertSelectedRanges(removed, [{ ...lines(2), endColumn: 2, startColumn: 2 }])).toBe(
			removed.original,
		);
	});
});
