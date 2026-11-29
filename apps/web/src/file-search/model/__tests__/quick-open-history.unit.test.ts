import { describe, expect, it } from 'vitest';

import { filePathKey, type FilePathRules } from '../../../file-session';
import {
	EMPTY_QUICK_OPEN_HISTORY,
	recordQuickOpenHistory,
	scopeQuickOpenHistory,
	type QuickOpenHistory,
} from '../quick-open-history';

const RULES: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };

function open(history: QuickOpenHistory, path: string): QuickOpenHistory {
	return recordQuickOpenHistory(history, { key: filePathKey(path, RULES), path });
}

/** A history that followed `root` and recorded the files in order, the last the most recent. */
function opened(root: string, paths: readonly string[]): QuickOpenHistory {
	return paths.reduce(open, scopeQuickOpenHistory(EMPTY_QUICK_OPEN_HISTORY, root, RULES));
}

function listed(history: QuickOpenHistory): string[] {
	return history.entries.map(({ path }) => path);
}

// The owner's rule (A39) for the history as the Workspace's root moves.
describe('the Quick Open history as the root moves', () => {
	it('stays the same while the root moves within one directory tree', () => {
		const history = opened('/repo/apps/web', ['/repo/apps/web/a.ts', '/repo/b.ts', '/notes.txt']);
		let moved = history;
		for (const root of ['/repo', '/repo/docs', '/repo/apps/web/src', '/repo/apps/web']) {
			moved = scopeQuickOpenHistory(moved, root, RULES);
			expect(listed(moved)).toEqual(listed(history));
		}
	});

	it('puts away the files of a tree it leaves and brings them back first when it returns', () => {
		const left = scopeQuickOpenHistory(
			opened('/repo', ['/repo/a.ts', '/notes.txt', '/repo/b.ts']),
			'/worktree',
			RULES,
		);
		expect(listed(left)).toEqual(['/notes.txt']);

		const returned = scopeQuickOpenHistory(open(left, '/worktree/c.ts'), '/repo', RULES);
		expect(listed(returned)).toEqual(['/repo/b.ts', '/repo/a.ts', '/notes.txt']);
		expect(listed(scopeQuickOpenHistory(returned, '/worktree', RULES))).toEqual([
			'/worktree/c.ts',
			'/notes.txt',
		]);
	});

	it('keeps the files of the 20 trees it left last', () => {
		let history = opened('/tree-0', ['/tree-0/file.ts']);
		for (let index = 1; index <= 21; index += 1) {
			history = open(
				scopeQuickOpenHistory(history, `/tree-${index}`, RULES),
				`/tree-${index}/file.ts`,
			);
		}
		// The first tree was left before the 20 trees left since, so its files are gone.
		expect(listed(scopeQuickOpenHistory(history, '/tree-0', RULES))).toEqual([]);
		expect(listed(scopeQuickOpenHistory(history, '/tree-2', RULES))).toEqual(['/tree-2/file.ts']);
	});
});
