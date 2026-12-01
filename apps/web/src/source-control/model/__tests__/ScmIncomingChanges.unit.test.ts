import { describe, expect, it, vi } from 'vitest';

import {
	MemoryFileSessionPort,
	type FileResult,
	type GitCommitChange,
	type GitRepositorySummary,
} from '../../../file-session';
import { scmIncomingChangesOf } from '../scmIncomingChangesOf';

const WORKSPACE = 'workspace-1';

type Page = FileResult<{
	readonly changes: readonly GitCommitChange[];
	readonly cursor: string | null;
}>;

function change(type: GitCommitChange['type'], path: string, original: string | null = null) {
	return { original, path, type };
}

/** A machine whose Git answers what `answer` holds for the commits it is asked about. */
function machine(answer: (from: string | null, to: string) => Page) {
	const port = new MemoryFileSessionPort();
	port.makeDirectory('/w');
	port.setRoot(WORKSPACE, '/w');
	const { git } = port.open(WORKSPACE);
	const asked: string[] = [];
	vi.spyOn(git, 'changes').mockImplementation(({ from, to }) => {
		asked.push(`${from ?? ''}..${to}`);
		return Promise.resolve(answer(from, to));
	});
	const incoming = scmIncomingChangesOf(git);
	const summarize = (head: string, upstream: GitRepositorySummary['upstream']): void => {
		port.git.setSummary(WORKSPACE, {
			candidates: [],
			git: { state: 'ok', version: '2.47.1' },
			repositories: [
				{
					busy: null,
					commonDirectory: null,
					counts: { index: 0, merge: 0, untracked: 0, workingTree: 0 },
					head: { branch: 'main', commit: head, detached: false, unborn: false },
					kind: 'root',
					operation: 'none',
					repository: '/w',
					revision: 1,
					stale: false,
					submodules: null,
					truncated: false,
					upstream,
					warm: true,
				},
			],
			repositoriesTruncated: false,
			unsafe: [],
		});
	};
	return { asked, incoming, summarize };
}

const behind = (commit: string) => ({ ahead: 0, behind: 2, commit, name: 'origin/main' });

describe('what an upstream changed', () => {
	it('is read once for where the branch and its upstream are, and is none once they meet', async () => {
		const { asked, incoming, summarize } = machine((_from, to) => ({
			kind: 'ok',
			value: {
				changes: [
					change('modified', `/w/${to}`),
					change('added', '/w/new'),
					change('renamed', '/w/to', '/w/from'),
				],
				cursor: null,
			},
		}));
		const unfollow = incoming.subscribe(() => undefined);
		summarize('a', behind('b'));
		await vi.waitFor(() =>
			expect([...incoming.paths]).toEqual([
				['/w/b', 'modified'],
				['/w/new', 'added'],
				['/w/from', 'renamed'],
			]),
		);
		summarize('a', behind('b'));
		await vi.waitFor(() => expect(asked).toEqual(['a..b']));

		summarize('a', behind('c'));
		await vi.waitFor(() => expect(incoming.paths.has('/w/c')).toBe(true));
		expect(incoming.paths.has('/w/b')).toBe(false);

		summarize('c', { ahead: 0, behind: 0, commit: null, name: 'origin/main' });
		await vi.waitFor(() => expect(incoming.paths.size).toBe(0));
		expect(asked).toEqual(['a..b', 'a..c']);
		unfollow();
	});

	it('is asked for again after a lost link, and not after Git could not say', async () => {
		const answers: Page[] = [
			{ error: { code: 'remote-disconnected' }, kind: 'error' },
			{ error: { code: 'git-failed' }, kind: 'error' },
		];
		const { asked, incoming, summarize } = machine(
			() => answers.shift() ?? { kind: 'ok', value: { changes: [], cursor: null } },
		);
		incoming.subscribe(() => undefined);
		summarize('a', behind('b'));
		await vi.waitFor(() => expect(asked).toHaveLength(1));
		await Promise.resolve();
		summarize('a', behind('b'));
		await vi.waitFor(() => expect(asked).toHaveLength(2));
		await Promise.resolve();
		summarize('a', behind('b'));
		await Promise.resolve();
		await Promise.resolve();
		expect(asked).toHaveLength(2);
	});
});
