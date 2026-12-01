import { describe, expect, it } from 'vitest';

import type { GitStatusEntry } from '../../../file-session';
import { applyScmChange, type ScmRanChange } from '../applyScmChange';
import { scmResourceGroups } from '../scm-resource';

function entry(path: string, letters: string, original: string | null = null): GitStatusEntry {
	const [x = '.', y = '.'] = letters;
	return { original, path, submodule: false, x, y };
}

/** The rows of a status after a change, each group's as its statuses and paths. */
function after(entries: readonly GitStatusEntry[], change: ScmRanChange) {
	const { index, merge, workingTree } = applyScmChange(scmResourceGroups(entries), change);
	const rows = (resources: typeof index): readonly string[] =>
		resources.map(({ path, status }) => `${status} ${path}`);
	return { index: rows(index), merge: rows(merge), workingTree: rows(workingTree) };
}

describe('the rows that a change leaves', () => {
	it('hold a path’s staged change once, whichever change of it was staged', () => {
		const entries = [entry('both', 'MM'), entry('conflict', 'UU'), entry('gone', '.D')];
		expect(after(entries, { op: 'stage', paths: ['both', 'conflict', 'gone'] })).toEqual({
			index: ['index-modified both', 'index-modified conflict', 'index-deleted gone'],
			merge: [],
			workingTree: [],
		});
	});

	it('hold what the working tree still has of an unstaged path', () => {
		const entries = [
			entry('both', 'MM'),
			entry('lost', 'AD'),
			entry('new', 'AM'),
			entry('to', 'R.', 'from'),
			entry('staged', 'M.'),
		];
		const paths = ['both', 'lost', 'new', 'to'];
		expect(after(entries, { op: 'unstage', paths })).toEqual({
			index: ['index-deleted from', 'index-modified staged'],
			merge: [],
			workingTree: ['modified both', 'untracked new', 'untracked to'],
		});
	});

	it('hold what a commit leaves out', () => {
		const entries = [entry('staged', 'M.'), entry('tracked', '.M'), entry('new', '??')];
		const left = (all: 'all' | 'none' | 'tracked'): readonly string[] =>
			after(entries, { all, op: 'commit' }).workingTree;
		expect(left('none')).toEqual(['modified tracked', 'untracked new']);
		expect(left('tracked')).toEqual(['untracked new']);
		expect(left('all')).toEqual([]);
	});
});
