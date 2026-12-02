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
	// The terminal writes every link's path with `/`, a Windows machine's paths included.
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
			terminalDirectory: () => Promise.resolve(null),
			workspaceId: WORKSPACE,
		};

		const outcome = await openTerminalFileLink(
			link,
			{ path: 'C:/w/src/a.ts' },
			new AbortController().signal,
		);

		expect(outcome).toEqual({ kind: 'completed' });
		expect(opened).toEqual(['C:\\w\\src\\a.ts']);
	});

	// Without a directory its shell reported, the terminal leaves a link's path as it wrote it.
	it("opens a relative link from where its terminal stands, then from the Workspace's root", async () => {
		const port = new MemoryFileSessionPort({
			rules: { caseSensitive: true, os: 'linux', separator: '/' },
		});
		port.writeFile('/w/app/README.md', 'app');
		port.writeFile('/w/README.md', 'root');
		port.writeFile('/w/docs/guide.md', 'guide');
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
			terminalDirectory: () => Promise.resolve('/w/app'),
			workspaceId: WORKSPACE,
		};
		const follow = (target: WorkbenchTerminalFileTarget) =>
			openTerminalFileLink(link, target, new AbortController().signal);
		const completed = { kind: 'completed' };

		await expect(follow({ column: 2, line: 3, path: 'README.md' })).resolves.toEqual(completed);
		await expect(follow({ path: 'docs/guide.md' })).resolves.toEqual(completed);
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
});
