import { describe, expect, it, vi } from 'vitest';

import type { FileResult, GitLineCount } from '../../../file-session';
import type { ScmResource, ScmResourceGroups } from '../scm-resource';
import { ScmLineCounts } from '../ScmLineCounts';
import type { ScmRepositoryState } from '../ScmWorkspace';

const FILE = '/w/file';

function resource(group: ScmResource['group'], status: ScmResource['status']): ScmResource {
	return { group, original: null, path: FILE, status, submodule: false };
}

/** One file staged and then changed again, as a new status lists it. */
function bothGroups(): ScmResourceGroups {
	return {
		index: [resource('index', 'index-modified')],
		merge: [],
		workingTree: [resource('workingTree', 'modified')],
	};
}

function repository(groups: ScmResourceGroups, path = '/w'): ScmRepositoryState {
	return {
		groups,
		loading: false,
		optimistic: false,
		summary: {
			busy: null,
			commonDirectory: null,
			counts: { index: 1, merge: 0, untracked: 0, workingTree: 1 },
			head: { branch: 'main', commit: 'a'.repeat(40), detached: false, unborn: false },
			kind: 'root',
			operation: 'none',
			repository: path,
			revision: 1,
			stale: false,
			submodules: null,
			truncated: false,
			upstream: null,
			warm: true,
		},
	};
}

function counted(insertions: number): FileResult<readonly GitLineCount[]> {
	return { kind: 'ok', value: [{ deletions: 0, insertions, path: FILE }] };
}

/** Counts over a Git that answers when the test does. */
function lineCounts() {
	const asked: {
		readonly answer: (result: FileResult<readonly GitLineCount[]>) => void;
		readonly repository: string;
		readonly signal: AbortSignal;
		readonly staged: boolean;
	}[] = [];
	const counts = new ScmLineCounts(
		{
			lineCounts: ({ repository: path, staged }, signal) =>
				new Promise((answer) => {
					asked.push({ answer, repository: path, signal, staged });
				}),
		},
		() => undefined,
	);
	const shown = () => {
		const own = counts.counts.get('/w');
		return own === undefined
			? null
			: [own.index.get(FILE)?.insertions, own.workingTree.get(FILE)?.insertions];
	};
	const next = async (index: number) => {
		await vi.waitFor(() => expect(asked.length).toBeGreaterThan(index));
		const request = asked[index];
		if (request === undefined) throw new Error('nothing was asked');
		return request;
	};
	return { asked, counts, next, shown };
}

describe('line counts of the changes a view lists', () => {
	it('finish while newer statuses come, which are then counted once, never two at a time', async () => {
		const { asked, counts, next, shown } = lineCounts();
		counts.follow([repository(bothGroups())]);
		const staged = await next(0);
		counts.follow([repository(bothGroups())]);
		counts.follow([repository(bothGroups())]);
		expect(staged.signal.aborted).toBe(false);
		expect(asked).toHaveLength(1);
		staged.answer(counted(1));
		(await next(1)).answer(counted(2));
		await vi.waitFor(() => expect(shown()).toEqual([1, 2]));

		(await next(2)).answer(counted(3));
		(await next(3)).answer(counted(4));
		await vi.waitFor(() => expect(shown()).toEqual([3, 4]));
		expect(asked.map((each) => each.staged)).toEqual([true, false, true, false]);
	});

	it('take turns, so that a repository that keeps changing holds up no other', async () => {
		const { asked, counts, next } = lineCounts();
		const quiet = repository(bothGroups(), '/quiet');
		counts.follow([repository(bothGroups()), quiet]);
		const staged = await next(0);
		counts.follow([repository(bothGroups()), quiet]);
		staged.answer(counted(1));
		(await next(1)).answer(counted(2));
		await next(2);
		expect(asked.map((each) => each.repository)).toEqual(['/w', '/w', '/quiet']);
	});

	it('stay until newer ones are here, and a count that fails takes those of its group alone', async () => {
		const { counts, next, shown } = lineCounts();
		counts.follow([repository(bothGroups())]);
		(await next(0)).answer(counted(1));
		(await next(1)).answer(counted(2));
		await vi.waitFor(() => expect(shown()).toEqual([1, 2]));

		counts.follow([repository(bothGroups())]);
		const failing = await next(2);
		expect(shown()).toEqual([1, 2]);
		failing.answer({ error: { code: 'timeout' }, kind: 'error' });
		(await next(3)).answer(counted(3));
		await vi.waitFor(() => expect(shown()).toEqual([undefined, 3]));
	});

	it('go and end with what is followed, and a late answer brings none back', async () => {
		const { asked, counts, next, shown } = lineCounts();
		counts.follow([repository(bothGroups())]);
		(await next(0)).answer(counted(1));
		(await next(1)).answer(counted(2));
		await vi.waitFor(() => expect(shown()).toEqual([1, 2]));

		counts.follow([repository(bothGroups())]);
		const late = await next(2);
		counts.follow([]);
		expect(shown()).toBeNull();
		expect(late.signal.aborted).toBe(true);
		late.answer(counted(3));
		await Promise.resolve();
		await Promise.resolve();
		expect(shown()).toBeNull();
		expect(asked).toHaveLength(3);
	});
});
