import { describe, expect, it, vi } from 'vitest';

import { encodeFileContentEditor, FileOverlayRegistry } from '../../../file-overlay';
import { FileSessionRegistry, MemoryFileSessionPort, type GitPrompt } from '../../../file-session';
import { WorkbenchCommitMessages } from '../WorkbenchCommitMessages';
import { WorkbenchGitSessions } from '../WorkbenchGitSessions';

/**
 * One window over these Workspaces, whose message tabs Git's editor prompts open; with `areas`, a
 * window whose Panels show the Workspaces' files, which opens only what no content can name itself.
 */
function windowOver(...workspaces: readonly string[]) {
	return windowWith(false, ...workspaces);
}

function windowWith(areas: boolean, ...workspaces: readonly string[]) {
	const port = new MemoryFileSessionPort();
	const sessions = new FileSessionRegistry(port);
	const gitSessions = new WorkbenchGitSessions(sessions);
	const overlays = new FileOverlayRegistry(undefined, areas);
	const opened: string[] = [];
	for (const workspace of workspaces) {
		port.makeDirectory(`/${workspace}`);
		port.setRoot(workspace, `/${workspace}`);
	}
	const messages = new WorkbenchCommitMessages({
		open: (workspace, input) => {
			opened.push(input.resource.path);
			if (areas && encodeFileContentEditor(input) !== null) return;
			overlays.store(workspace).dispatch({ input, preview: false, type: 'file-opened' });
		},
		storeOf: (workspace) => overlays.store(workspace),
		tabMachine: () => undefined,
	});
	gitSessions.each((session) => messages.follow(session));
	return {
		answers: () =>
			port.git
				.answers()
				.map(({ answer, promptId, workspaceId }) => ({ answer, promptId, workspaceId })),
		close: (workspace: string, name: string) => {
			const ids = [`commit-message:/${workspace}/.git/${name}`];
			overlays
				.store(workspace)
				.dispatch({ target: { ids, kind: 'tabs' }, type: 'close-requested' });
		},
		opened,
		overlays,
		port,
		/** Shows a Workspace until the returned call, as the window holds its session. */
		show: (workspace: string) => {
			const hold = sessions.hold(workspace);
			const leave = gitSessions.show(hold.session);
			return () => {
				leave();
				hold.release();
			};
		},
		/** What a commit of the shown Workspace keeps until the returned call. */
		startCommit: (workspace: string) => {
			const hold = sessions.hold(workspace);
			const release = gitSessions.keep(hold.session);
			hold.release();
			return release;
		},
		tabs: (workspace: string) =>
			overlays
				.store(workspace)
				.state.getState()
				.tabs.tabs.map((tab) => tab.id),
	};
}

function editor(id: string, path: string): GitPrompt {
	return { id, kind: 'editor', path, repository: '/w', text: '' };
}

const WRITTEN = { kind: 'value', value: '' } as const;

describe('a replaced prompt', () => {
	it('answers only the prompt Git still waits on as the message closes', async () => {
		const { answers, close, opened, port, show, tabs } = windowOver('a');
		show('a');
		port.git.prompt('a', editor('first', '/a/.git/COMMIT_EDITMSG'));
		await vi.waitFor(() => expect(tabs('a')).toEqual(['commit-message:/a/.git/COMMIT_EDITMSG']));

		port.git.closePrompt('a', 'first');
		port.git.prompt('a', editor('second', '/a/.git/COMMIT_EDITMSG'));
		await vi.waitFor(() => expect(opened).toHaveLength(2));
		expect(tabs('a')).toHaveLength(1);
		expect(answers()).toEqual([]);

		close('a', 'COMMIT_EDITMSG');
		await vi.waitFor(() =>
			expect(answers()).toEqual([{ answer: WRITTEN, promptId: 'second', workspaceId: 'a' }]),
		);
	});

	it('opens no message for a prompt that closed while its file was looked up', async () => {
		const { answers, port, show, tabs } = windowOver('a');
		show('a');
		port.git.prompt('a', editor('first', '/a/.git/COMMIT_EDITMSG'));
		port.git.closePrompt('a', 'first');
		port.git.prompt('a', editor('second', '/a/.git/MERGE_MSG'));

		await vi.waitFor(() => expect(tabs('a')).toEqual(['commit-message:/a/.git/MERGE_MSG']));
		expect(answers()).toEqual([]);
	});
});

describe('a Workspace switch', () => {
	it('keeps the left Workspace’s message while its commit waits, and answers as it closes', async () => {
		const { answers, close, port, show, startCommit, tabs } = windowOver('a', 'b');
		const leave = show('a');
		const committed = startCommit('a');
		leave();
		show('b');
		port.git.prompt('a', editor('a1', '/a/.git/COMMIT_EDITMSG'));
		port.git.prompt('b', editor('b1', '/b/.git/COMMIT_EDITMSG'));
		await vi.waitFor(() => expect([...tabs('a'), ...tabs('b')]).toHaveLength(2));
		expect(answers()).toEqual([]);

		close('a', 'COMMIT_EDITMSG');
		await vi.waitFor(() =>
			expect(answers()).toEqual([{ answer: WRITTEN, promptId: 'a1', workspaceId: 'a' }]),
		);

		committed();
		port.git.prompt('a', editor('a2', '/a/.git/COMMIT_EDITMSG'));
		close('b', 'COMMIT_EDITMSG');
		await vi.waitFor(() => expect(answers()).toHaveLength(2));
		expect(answers()[1]).toEqual({ answer: WRITTEN, promptId: 'b1', workspaceId: 'b' });
		expect(tabs('a')).toEqual([]);
	});
});

describe('a hidden window', () => {
	it('leaves Git waiting while the overlay is out of sight, until the message closes', async () => {
		const { answers, close, overlays, port, show, tabs } = windowOver('a');
		show('a');
		port.git.prompt('a', editor('message', '/a/.git/COMMIT_EDITMSG'));
		await vi.waitFor(() => expect(tabs('a')).toHaveLength(1));

		overlays.store('a').dispatch({ type: 'dismissed' });
		expect(overlays.store('a').state.getState().mode.kind).toBe('pip');
		expect(answers()).toEqual([]);

		close('a', 'COMMIT_EDITMSG');
		await vi.waitFor(() =>
			expect(answers()).toEqual([{ answer: WRITTEN, promptId: 'message', workspaceId: 'a' }]),
		);
	});
});

describe('a window whose Panels show the files', () => {
	it('keeps the message in its own overlay while the Panels change, until it closes', async () => {
		const { answers, close, overlays, port, show, tabs } = windowWith(true, 'a');
		show('a');
		port.git.prompt('a', editor('message', '/a/.git/COMMIT_EDITMSG'));
		await vi.waitFor(() => expect(tabs('a')).toEqual(['commit-message:/a/.git/COMMIT_EDITMSG']));
		expect(overlays.store('a').state.getState().mode.kind).toBe('open');

		// A file content comes and goes in the Panels, which the overlay's row leaves alone.
		const resource = { key: '/a/notes.md', path: '/a/notes.md' };
		const store = overlays.store('a');
		const content = {
			input: { kind: 'file', resource } as const,
			machine: undefined,
			terminal: undefined,
		};
		store.dispatch({ closed: [], contents: [content], type: 'tabs-synced' });
		store.dispatch({ closed: ['file:/a/notes.md'], contents: [], type: 'tabs-synced' });
		expect(tabs('a')).toEqual(['commit-message:/a/.git/COMMIT_EDITMSG']);
		expect(answers()).toEqual([]);

		close('a', 'COMMIT_EDITMSG');
		await vi.waitFor(() =>
			expect(answers()).toEqual([{ answer: WRITTEN, promptId: 'message', workspaceId: 'a' }]),
		);
		expect(store.state.getState().mode.kind).toBe('closed');
	});
});
