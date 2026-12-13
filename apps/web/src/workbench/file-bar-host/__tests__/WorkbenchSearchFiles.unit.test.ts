import { ActionRuntime, defineAction } from '@orchbee/actions';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FILE_OVERLAY_ACTION_IDS, fileOverlayOpenInput } from '../../../file-overlay';
import { FileQuickOpen } from '../../../file-search';
import { FileSessionRegistry, MemoryFileSessionPort } from '../../../file-session';
import { WorkbenchSearchFiles } from '../WorkbenchSearchFiles';

// Workspace identities are 32 hexadecimal digits.
const WORKSPACE = '0123456789abcdef0123456789abcdef';

function unused(what: string): never {
	throw new Error(`Search's Files asked for ${what}.`);
}

/**
 * Search's Files for a Windows machine whose Workspace's root is `C:\w`, with a file outside it,
 * and the input of each file it opened.
 */
function windowsFiles() {
	const port = new MemoryFileSessionPort({
		capabilities: ['files', 'files-edit', 'files-search'],
		rules: { caseSensitive: false, os: 'windows', separator: '\\' },
	});
	for (const path of ['C:\\w\\src\\a.ts', 'C:\\w\\src\\b.ts', 'C:\\outside\\notes.txt']) {
		port.writeFile(path, '');
	}
	port.setRoot(WORKSPACE, 'C:\\w');
	const runtime = new ActionRuntime();
	const scope = runtime.createScope('workbench');
	const opened: unknown[] = [];
	// The overlay's Open File as Search binds it, with the input contract the overlay parses.
	runtime.register(
		scope,
		defineAction({
			category: { id: 'view', title: { defaultMessage: 'View' } },
			execution: { concurrency: 'parallel', concurrencyKey: () => 'open', mode: 'foreground' },
			getAvailability: () => ({ kind: 'enabled' }),
			getDiscoveryAvailability: () => ({ kind: 'enabled' }),
			handler: {
				execute: (context, input) => {
					context.markCommitted();
					opened.push(input);
					return { kind: 'completed' };
				},
			},
			id: FILE_OVERLAY_ACTION_IDS.openFile,
			input: fileOverlayOpenInput,
			title: { defaultMessage: 'Open File' },
		}),
	);
	const files = new WorkbenchSearchFiles({
		currentFile: () => null,
		label: 'Files',
		locale: 'en-US',
		quickOpen: new FileQuickOpen({
			activePath: () => null,
			canGoToLine: () => false,
			goToLine: () => unused('Go to Line'),
			keysOf: () => undefined,
			openTexts: () => unused('open texts'),
			picker: { pick: () => unused('the picker') },
			searchActions: () => unused('Actions'),
			sessions: new FileSessionRegistry(port),
			storage: undefined,
			unsaved: () => false,
		}),
		runtime,
		scope,
		workspaceId: WORKSPACE,
	});
	const subscription = files.subscribe(() => undefined);
	const found = async (text: string) => {
		const searching = files.search(text, null, new AbortController().signal);
		// The root comes, the list loads and the typing delay runs out.
		await vi.advanceTimersByTimeAsync(1_000);
		return (await searching).flatMap((section) => section.results);
	};
	return {
		dispose: () => subscription.dispose(),
		/** The files a text lists, by path in any order, each marked when the text names it. */
		search: async (text: string) =>
			(await found(text))
				.map((result) => `${result.named === true ? 'named ' : ''}${result.path ?? ''}`)
				.sort(),
		/** Opens the file a text lists first, and gives the input the overlay was asked to open. */
		openFirst: async (text: string) => {
			const first = (await found(text))[0];
			if (first?.invocation.kind !== 'ready') throw new Error(`${text} lists no file to open.`);
			await runtime.executePrepared(first.invocation.prepared).completion;
			return opened.at(-1);
		},
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('WorkbenchSearchFiles', () => {
	// As VS Code's Quick Open: a path typed whole, from `~` too, or below the root, names its file.
	it('lists the file a typed path names, opening it at a typed line even outside the root', async () => {
		const { dispose, openFirst, search } = windowsFiles();

		await expect(search('C:\\outside\\notes.txt:3')).resolves.toEqual([
			'named C:\\outside\\notes.txt',
		]);
		await expect(search('~/outside/notes.txt')).resolves.toEqual(['named C:\\outside\\notes.txt']);
		await expect(openFirst('c:/outside/notes.txt:3:2')).resolves.toMatchObject({
			grant: 'quick-open',
			resource: { path: 'C:\\outside\\notes.txt' },
			selection: { endColumn: 2, endLineNumber: 3, startColumn: 2, startLineNumber: 3 },
		});
		await expect(search('src\\a.ts')).resolves.toEqual(['named src\\a.ts']);
		// A folder, or a path that names nothing, finds files as any other text does.
		await expect(search('C:\\w\\src')).resolves.toEqual([]);
		await expect(search('src\\')).resolves.toEqual(['src\\a.ts', 'src\\b.ts']);
		await expect(search('src\\a:12')).resolves.toEqual(['src\\a.ts']);
		dispose();
	});
});
