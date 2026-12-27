import { ActionRuntime, type ActionExecution } from '@orchbee/actions';
import { describe, expect, it } from 'vitest';

import type { FileOverlayOpenFile } from '../../../file-overlay';
import { FileSessionRegistry, MemoryFileSessionPort } from '../../../file-session';
import type { WorkbenchTerminalFileTarget } from '../../types/workbench-terminal-surface';
import { openTerminalFileLink } from '../openTerminalFileLink';

const WORKSPACE = 'workspace-1';

/** An open the overlay finished at once, as it opens a file it can show. */
const OPENED: ActionExecution<void> = {
	cancel: () => undefined,
	completion: Promise.resolve({ kind: 'completed' }),
	executionId: 'opened',
	getSnapshot: () => ({ progress: null, result: { kind: 'completed' }, state: 'completed' }),
	subscribe: () => ({ dispose: () => undefined }),
};

describe('openTerminalFileLink', () => {
	// The terminal writes every link's path with `/`, a Windows machine's paths included, and an
	// Agent names its files there with `\`.
	it("opens a link to a Windows machine's file by the path that machine writes", async () => {
		const port = new MemoryFileSessionPort({
			rules: { caseSensitive: false, os: 'windows', separator: '\\' },
		});
		port.writeFile('C:\\w\\src\\a.ts', 'a');
		port.setRoot(WORKSPACE, 'C:\\w');
		const opened: string[] = [];
		const openFile: FileOverlayOpenFile = (input) => {
			if ('resource' in input) opened.push(input.resource.path);
			return OPENED;
		};
		const link = {
			actionScope: new ActionRuntime().createScope('workbench'),
			openFile,
			sessions: new FileSessionRegistry(port),
			terminal: null,
			terminalDirectory: () => Promise.resolve('C:\\w\\src'),
			workspaceId: WORKSPACE,
		};
		const follow = (path: string) =>
			openTerminalFileLink(link, { path }, new AbortController().signal);

		await expect(follow('C:/w/src/a.ts')).resolves.toEqual({ kind: 'completed' });
		await expect(follow('C:\\w\\src\\a.ts')).resolves.toEqual({ kind: 'completed' });
		await expect(follow('..\\src\\a.ts')).resolves.toEqual({ kind: 'completed' });

		expect(opened).toEqual(Array.from({ length: 3 }, () => 'C:\\w\\src\\a.ts'));
	});

	// Without a directory its shell reported, the terminal leaves a link's path as it wrote it.
	it("opens a relative link from where its terminal stands, then from the Workspace's root", async () => {
		const port = new MemoryFileSessionPort({
			rules: { caseSensitive: true, os: 'linux', separator: '/' },
		});
		port.writeFile('/w/app/README.md', 'app');
		port.writeFile('/w/README.md', 'root');
		port.writeFile('/w/docs/guide.md', 'guide');
		port.writeFile('/w/app/logs/today.txt', 'today');
		port.writeFile('/w/logs', 'a different file at the root');
		port.setRoot(WORKSPACE, '/w');
		const opened: unknown[] = [];
		const openFile: FileOverlayOpenFile = (input) => {
			if ('resource' in input) opened.push([input.resource.path, input.selection]);
			return OPENED;
		};
		const link = {
			actionScope: new ActionRuntime().createScope('workbench'),
			openFile,
			sessions: new FileSessionRegistry(port),
			terminal: null,
			terminalDirectory: () => Promise.resolve('/w/app'),
			workspaceId: WORKSPACE,
		};
		const follow = (target: WorkbenchTerminalFileTarget) =>
			openTerminalFileLink(link, target, new AbortController().signal);
		const completed = { kind: 'completed' };

		await expect(follow({ column: 2, line: 3, path: 'README.md' })).resolves.toEqual(completed);
		await expect(follow({ path: 'docs/guide.md' })).resolves.toEqual(completed);
		// An existing folder wins over an unrelated file at a fallback location.
		await expect(follow({ path: 'logs' })).resolves.toMatchObject({ code: 'is-directory' });
		// From `/w/app` it climbs out of the Workspace, so it is tried without the climb.
		await expect(follow({ path: '../../docs/guide.md' })).resolves.toEqual(completed);
		await expect(follow({ path: 'gone.md' })).resolves.toEqual({
			code: 'not-found',
			kind: 'failed',
			retryable: false,
		});

		expect(opened).toEqual([
			['/w/app/README.md', { endColumn: 2, endLineNumber: 3, startColumn: 2, startLineNumber: 3 }],
			['/w/docs/guide.md', undefined],
			['/w/docs/guide.md', undefined],
		]);
	});

	// The files service takes absolute paths only, so `~` must not reach it as written.
	it("opens a link from `~` in the home folder of the terminal's machine", async () => {
		const follow = async (capabilities: readonly ('files' | 'files-edit')[]) => {
			const port = new MemoryFileSessionPort({
				capabilities,
				rules: { caseSensitive: true, os: 'linux', separator: '/' },
			});
			// The memory machine's home is its root.
			port.writeFile('/notes/today.md', 'today');
			port.setRoot(WORKSPACE, '/w');
			const opened: string[] = [];
			const openFile: FileOverlayOpenFile = (input) => {
				if ('resource' in input) opened.push(input.resource.path);
				return OPENED;
			};
			const link = {
				actionScope: new ActionRuntime().createScope('workbench'),
				openFile,
				sessions: new FileSessionRegistry(port),
				terminal: null,
				terminalDirectory: () => Promise.resolve('/w'),
				workspaceId: WORKSPACE,
			};
			const outcome = await openTerminalFileLink(
				link,
				{ path: '~/notes/today.md' },
				new AbortController().signal,
			);
			return { opened, outcome };
		};

		await expect(follow(['files', 'files-edit'])).resolves.toEqual({
			opened: ['/notes/today.md'],
			outcome: { kind: 'completed' },
		});
		// A session that cannot edit files does not report the home folder.
		await expect(follow(['files'])).resolves.toEqual({
			opened: [],
			outcome: { code: 'unsupported', kind: 'failed', retryable: false },
		});
	});

	// The click grants the one file it opens, as a pick in Quick Open does; its tab takes its own grant.
	it("opens a file past the Workspace's root by the link's grant, and grants nothing else", async () => {
		const port = new MemoryFileSessionPort({
			rules: { caseSensitive: true, os: 'linux', separator: '/' },
		});
		port.writeFile('/w/README.md', 'root');
		port.writeFile('/other/notes.md', 'notes');
		port.setRoot(WORKSPACE, '/w');
		const opened: unknown[] = [];
		const openFile: FileOverlayOpenFile = (input) => {
			if ('resource' in input) {
				opened.push([input.resource.path, input.grant, input.selection?.startLineNumber]);
			}
			return OPENED;
		};
		const sessions = new FileSessionRegistry(port);
		const link = {
			actionScope: new ActionRuntime().createScope('workbench'),
			openFile,
			sessions,
			terminal: null,
			terminalDirectory: () => Promise.resolve('/w'),
			workspaceId: WORKSPACE,
		};
		const follow = (target: WorkbenchTerminalFileTarget) =>
			openTerminalFileLink(link, target, new AbortController().signal);
		const failure = (code: string) => ({ code, kind: 'failed', retryable: false });
		// Held across the links, so the session keeps whatever grant one of them leaves.
		const held = sessions.hold(WORKSPACE);

		await expect(follow({ line: 4, path: '/other/notes.md' })).resolves.toEqual({
			kind: 'completed',
		});
		await expect(follow({ path: '../other/notes.md' })).resolves.toEqual({ kind: 'completed' });
		// A folder beyond the root grants no access and opens no tab.
		await expect(follow({ path: '/other' })).resolves.toMatchObject({ code: 'is-directory' });
		await expect(follow({ path: '/other/gone.md' })).resolves.toEqual(failure('not-found'));

		expect(opened).toEqual([
			['/other/notes.md', 'terminal-link', 4],
			['/other/notes.md', 'terminal-link', undefined],
		]);
		expect(port.grants().map(({ path, source }) => [path, source])).toEqual([
			['/other/notes.md', 'terminal-link'],
			['/other/notes.md', 'terminal-link'],
		]);
		await expect(
			held.session.tree.stat(['/other/notes.md'], new AbortController().signal),
		).resolves.toEqual({
			kind: 'ok',
			value: [{ error: { code: 'outside-scope' }, kind: 'error', path: '/other/notes.md' }],
		});
		held.release();
	});
});
