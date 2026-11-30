import { describe, expect, it } from 'vitest';

import {
	acceptedMergeConflict,
	comparedMergeConflicts,
	mergeConflicts,
	mergeConflictText,
	type MergeConflict,
	type MergeConflictRange,
	type MergeConflictText,
} from '../merge-conflicts';
import fixture from './fixtures/vscode-merge-conflicts.json';

// The fixture holds what the pinned VS Code's merge conflict extension reads in each text and makes
// of each conflict, so a rule this parser reads differently shows as a difference here.

function ranged(range: MergeConflictRange): readonly number[] {
	return [
		range.startLineNumber - 1,
		range.startColumn - 1,
		range.endLineNumber - 1,
		range.endColumn - 1,
	];
}

function region({ content, decorated, header }: MergeConflict['current']) {
	return { content: ranged(content), decorator: ranged(decorated), header: ranged(header) };
}

function described(text: MergeConflictText, conflict: MergeConflict) {
	const { ancestors, current, incoming, range, splitter } = conflict;
	return {
		accepted: {
			both: acceptedMergeConflict(text, conflict, 'both'),
			current: acceptedMergeConflict(text, conflict, 'current'),
			incoming: acceptedMergeConflict(text, conflict, 'incoming'),
		},
		ancestors: ancestors.map(region),
		current: region(current),
		incoming: region(incoming),
		range: ranged(range),
		splitter: ranged(splitter),
	};
}

const compared = fixture.cases.filter((each) => each.compared !== undefined);

describe('mergeConflicts', () => {
	it.each(fixture.cases)(
		"reads conflicts as VS Code's merge conflict extension in $text",
		(each) => {
			const text = mergeConflictText(each.text);
			const conflicts = mergeConflicts(text.lines);

			expect(conflicts.map((conflict) => described(text, conflict))).toEqual(each.conflicts);
		},
	);

	it.each(compared)(
		"compares both sides as VS Code's merge conflict extension in $text",
		(each) => {
			const text = mergeConflictText(each.text);
			const conflicts = mergeConflicts(text.lines);

			expect({
				current: comparedMergeConflicts(text, conflicts, 'current'),
				incoming: comparedMergeConflicts(text, conflicts, 'incoming'),
			}).toEqual(each.compared);
		},
	);
});
