import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { MemoryFileSessionPort, memoryCommitName } from '../../../file-session';
import { DEFAULT_GRAPH_COLUMNS } from '../graph-columns';
import { DEFAULT_GRAPH_PANES } from '../graph-panes';
import { DEFAULT_GRAPH_VIEW_OPTIONS } from '../graph-view-options';
import { GitGraphModel } from '../GitGraphModel';

const REPOSITORY = '/w';
const WORKSPACE = 'workspace-1';
const OLDER = memoryCommitName('older');
/** Longer than the graph lets a choice or a search rest before it reads. */
const RESTED_MS = 1000;

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

it('reads what was chosen and searched for while the machine did not answer, once it does', async () => {
	const port = new MemoryFileSessionPort({
		answering: 'immediate',
		capabilities: ['files', 'files-graph', 'files-history'],
	});
	port.makeDirectory(REPOSITORY);
	port.setRoot(WORKSPACE, REPOSITORY);
	port.git.setHistory(REPOSITORY, {
		commits: [
			{ authorName: 'Ada', name: 'newer', parents: ['older'] },
			{ authorName: 'Ben', name: 'older' },
		],
		refs: [{ commit: 'newer', name: 'refs/heads/main' }],
	});
	port.git.setSummary(WORKSPACE, {
		candidates: [],
		git: { state: 'ok', version: '2.47.1' },
		repositories: [
			{
				busy: null,
				commonDirectory: null,
				counts: { index: 0, merge: 0, untracked: 0, workingTree: 0 },
				head: { branch: 'main', commit: null, detached: false, unborn: false },
				kind: 'root',
				operation: 'none',
				repository: REPOSITORY,
				revision: 1,
				stale: false,
				submodules: null,
				truncated: false,
				upstream: null,
				warm: true,
			},
		],
		repositoriesTruncated: false,
		unsafe: [],
	});
	const model = new GitGraphModel({
		columns: DEFAULT_GRAPH_COLUMNS,
		onColumns: () => undefined,
		onOptions: () => undefined,
		onPanes: () => undefined,
		options: DEFAULT_GRAPH_VIEW_OPTIONS,
		panes: DEFAULT_GRAPH_PANES,
		repository: REPOSITORY,
	});
	const leave = model.follow(port.open(WORKSPACE));
	await vi.advanceTimersByTimeAsync(RESTED_MS);
	expect(model.state().history).not.toBeNull();

	port.disconnect();
	const wanted = { commit: OLDER, revision: 0, tags: [], untracked: false, versions: [] };
	model.changes.want(wanted);
	model.summaries.want([OLDER]);
	model.find('author:ben');
	await vi.advanceTimersByTimeAsync(RESTED_MS);
	expect(model.changes.state().details).toBeNull();
	expect(model.state().error).toBeNull();

	port.reconnect();
	await vi.advanceTimersByTimeAsync(RESTED_MS);
	expect(model.changes.state()).toMatchObject({ details: { commit: OLDER }, error: null });
	expect(model.summaries.of(OLDER)).toBeDefined();
	expect(model.state().find).toMatchObject({ busy: false, error: null, rows: [1] });
	leave();
	model.dispose();
});
