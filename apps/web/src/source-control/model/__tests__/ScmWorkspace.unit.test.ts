import { describe, expect, it, onTestFinished, vi } from 'vitest';

import {
	MemoryFileSessionPort,
	type GitPort,
	type GitRepositorySummary,
	type GitStatusEntry,
	type GitSummary,
} from '../../../file-session';
import { runScmChange } from '../runScmChange';
import { scmWorkspaceOf } from '../scmWorkspaceOf';

const WORKSPACE = 'workspace-1';
const NEVER = new AbortController().signal;

function entry(path: string, letters: string, original: string | null = null): GitStatusEntry {
	const [x = '.', y = '.'] = letters;
	return { original, path, submodule: false, x, y };
}

/** A machine whose one repository, `/w`, is at a status. */
function machine() {
	const port = new MemoryFileSessionPort();
	port.makeDirectory('/w');
	port.setRoot(WORKSPACE, '/w');
	const { git } = port.open(WORKSPACE);
	const workspace = scmWorkspaceOf(git);
	const summarize = (revision: number, facts: Partial<GitRepositorySummary> = {}): void => {
		const summary: GitSummary = {
			candidates: [],
			git: { state: 'ok', version: '2.47.1' },
			repositories: [
				{
					busy: null,
					commonDirectory: null,
					counts: { index: 0, merge: 0, untracked: 0, workingTree: 0 },
					head: { branch: 'main', commit: 'a'.repeat(40), detached: false, unborn: false },
					kind: 'root',
					operation: 'none',
					repository: '/w',
					revision,
					stale: false,
					submodules: null,
					truncated: false,
					upstream: null,
					warm: true,
					...facts,
				},
			],
			repositoriesTruncated: false,
			unsafe: [],
		};
		port.git.setSummary(WORKSPACE, summary);
	};
	return {
		git,
		port,
		/** Each row as its status and path, the groups after each other. */
		rows: (): readonly string[] => {
			const groups = workspace.state.repositories[0]?.groups ?? null;
			if (groups === null) return [];
			return [...groups.merge, ...groups.index, ...groups.workingTree].map(
				({ path, status }) => `${status} ${path}`,
			);
		},
		status: (
			revision: number,
			entries: readonly GitStatusEntry[],
			facts?: Partial<GitRepositorySummary>,
		): void => {
			port.git.setStatus('/w', revision, entries);
			summarize(revision, facts);
		},
		summarize,
		workspace,
	};
}

const run = (
	git: GitPort,
	mutation:
		| { readonly op: 'discard' | 'stage' | 'unstage'; readonly paths: readonly string[] }
		| { readonly op: 'clean'; readonly mode: 'trash'; readonly paths: readonly string[] },
) => runScmChange(git, { ...mutation, repository: '/w' }, NEVER);

describe('what was known before the link was lost', () => {
	it('shows until a service that starts again found the repositories, or that there are none', async () => {
		vi.useFakeTimers();
		onTestFinished(() => void vi.useRealTimers());
		const { port, rows, status, workspace } = machine();
		const nothing: GitSummary = {
			candidates: [],
			git: { state: 'ok', version: '2.47.1' },
			repositories: [],
			repositoriesTruncated: false,
			unsafe: [],
		};
		workspace.observe(() => undefined, { status: true });
		status(1, [entry('/w/a', '.M')]);
		await vi.advanceTimersByTimeAsync(0);
		const before = workspace.state.repositories[0]?.groups;
		expect(rows()).toEqual(['modified /w/a']);

		port.disconnect();
		port.git.setSummary(WORKSPACE, nothing);
		port.reconnect();
		await vi.advanceTimersByTimeAsync(500);
		expect(rows()).toEqual(['modified /w/a']);
		status(1, [entry('/w/a', '.M')]);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(workspace.state.outdated).toBe(false);
		expect(workspace.state.repositories[0]?.groups).toBe(before);

		port.disconnect();
		port.git.setSummary(WORKSPACE, nothing);
		port.reconnect();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(workspace.state.repositories).toEqual([]);
	});
});

describe('the rows of a change that ran', () => {
	it('show what it did at once, and then what the status after it says', async () => {
		const { git, rows, status, summarize, workspace } = machine();
		workspace.observe(() => undefined, { status: true });
		const counts = { index: 0, merge: 0, untracked: 1, workingTree: 1 };
		status(1, [entry('/w/a', '.M'), entry('/w/new', '??')], { counts });
		await vi.waitFor(() => expect(rows()).toEqual(['modified /w/a', 'untracked /w/new']));

		await run(git, { op: 'stage', paths: ['/w/a', '/w/new'] });
		expect(rows()).toEqual(['index-modified /w/a', 'index-added /w/new']);
		// A commit reads what is staged from the counts.
		const shown = workspace.state.repositories[0];
		expect(shown?.summary.counts).toEqual({ index: 2, merge: 0, untracked: 0, workingTree: 0 });

		// The summary of the change's end still holds the status from before it.
		summarize(1, { counts, stale: true });
		expect(rows()).toEqual(['index-modified /w/a', 'index-added /w/new']);

		// Someone edits the file again before the status is read.
		status(2, [entry('/w/a', 'MM'), entry('/w/new', 'A.')], { counts });
		await vi.waitFor(() =>
			expect(rows()).toEqual(['index-modified /w/a', 'index-added /w/new', 'modified /w/a']),
		);
		expect(workspace.state.repositories[0]?.summary.counts).toEqual(counts);
	});

	it('outlast a status from before the change that is still being read', async () => {
		const { git, port, rows, status, workspace } = machine();
		workspace.observe(() => undefined, { status: true });
		status(1, [entry('/w/a', '.M')]);
		await vi.waitFor(() => expect(rows()).toEqual(['modified /w/a']));

		// The status at revision 2 ends, and its pages are asked for, while the change runs.
		port.git.handle(() => {
			status(2, [entry('/w/a', '.M'), entry('/w/b', '.M')], { busy: 'stage' });
			return { kind: 'ok', value: { kind: 'done' } };
		});
		await run(git, { op: 'stage', paths: ['/w/a'] });
		await vi.waitFor(() => expect(workspace.state.repositories[0]?.loading).toBe(false));
		expect(rows()).toEqual(['index-modified /w/a', 'modified /w/b']);
	});

	it('are the status’s where it already counts the change', async () => {
		const { git, port, rows, status, workspace } = machine();
		workspace.observe(() => undefined, { status: true });
		status(1, [entry('/w/a', '.M')]);
		await vi.waitFor(() => expect(rows()).toEqual(['modified /w/a']));

		port.git.handle(() => {
			status(2, [entry('/w/a', 'MM')]);
			return { kind: 'ok', value: { kind: 'done' } };
		});
		await run(git, { op: 'stage', paths: ['/w/a'] });
		await vi.waitFor(() => expect(rows()).toEqual(['index-modified /w/a', 'modified /w/a']));
		expect(workspace.state.repositories[0]?.optimistic).toBe(false);
	});

	it('stay as they are when it failed, and lose only what a clean removed', async () => {
		const { git, port, rows, status, workspace } = machine();
		workspace.observe(() => undefined, { status: true });
		status(1, [entry('/w/a', '.M'), entry('/w/new', '??'), entry('/w/kept', '??')]);
		const all = ['modified /w/a', 'untracked /w/new', 'untracked /w/kept'];
		await vi.waitFor(() => expect(rows()).toEqual(all));

		port.git.handle(() => ({ error: { code: 'failed' }, kind: 'error' }));
		await run(git, { op: 'discard', paths: ['/w/a'] });
		expect(rows()).toEqual(all);

		port.git.handle(() => ({
			kind: 'ok',
			value: {
				items: [
					{ error: null, path: '/w/new' },
					{ error: { code: 'trash-failed' }, path: '/w/kept' },
				],
				kind: 'cleaned',
			},
		}));
		await run(git, { mode: 'trash', op: 'clean', paths: ['/w/new', '/w/kept'] });
		expect(rows()).toEqual(['modified /w/a', 'untracked /w/kept']);
	});
});
