import { createOrchbeeIntl } from '@orchbee/i18n';
import { expect, it, vi } from 'vitest';

import { MemoryFileSessionPort, type GitRepositorySummary } from '../../../file-session';
import { scmOverlayChanges } from '../scmOverlayChanges';

const WORKSPACE = 'workspace-1';
const COMMIT = 'c'.repeat(40);

const REPOSITORY: GitRepositorySummary = {
	busy: null,
	commonDirectory: null,
	counts: { index: 0, merge: 0, untracked: 0, workingTree: 0 },
	head: { branch: 'main', commit: COMMIT, detached: false, unborn: false },
	kind: 'root',
	operation: 'none',
	repository: '/w',
	revision: 1,
	stale: false,
	submodules: null,
	truncated: false,
	upstream: null,
	warm: true,
};

it("lists a commit's changes that a tab first asks for while Git starts again", async () => {
	const port = new MemoryFileSessionPort();
	port.makeDirectory('/w');
	port.setRoot(WORKSPACE, '/w');
	port.git.setSummary(WORKSPACE, {
		candidates: [],
		git: { state: 'ok', version: '2.47.1' },
		repositories: [REPOSITORY],
		repositoriesTruncated: false,
		unsafe: [],
	});
	const session = port.open(WORKSPACE);
	// Git refuses a repository until it has found it, as in a process that has just started.
	let found = true;
	vi.spyOn(session.git, 'changes').mockImplementation(() =>
		Promise.resolve(
			found
				? {
						kind: 'ok',
						value: {
							changes: [{ original: null, path: '/w/a.txt', type: 'modified' }],
							cursor: null,
						},
					}
				: { error: { code: 'not-found' }, kind: 'error' },
		),
	);
	const changes = scmOverlayChanges(session, createOrchbeeIntl('en-US'), {
		gitSessions: { each: () => () => undefined, keep: () => () => undefined },
		notifications: {
			notify: () => Promise.resolve({ kind: 'dismissed' }),
			showChanges: () => undefined,
			showGitOutput: () => undefined,
		},
		questions: { ask: () => Promise.resolve(null) },
		tabs: { git: () => null, list: () => null },
	});
	const listed = () => changes.commit('/w', COMMIT, null)?.map(({ name }) => name) ?? null;
	const stop = changes.subscribe(() => undefined);
	await vi.waitFor(() => expect(changes.shows('/w')).toBe(true));

	found = false;
	port.disconnect();
	expect(listed()).toBeNull();
	// Long enough for an answer that Git had not found the repository yet.
	await new Promise((resolve) => setTimeout(resolve, 5));
	found = true;
	port.reconnect();
	await vi.waitFor(() => expect(listed()).toEqual(['a.txt']));
	stop();
});
