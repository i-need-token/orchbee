import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	filePathKey,
	MemoryFileSessionPort,
	type FilePathRules,
	type FileUndoElement,
	type FileUndoStack,
	type FileWorkspaceSession,
} from '../../../file-session';
import type { TextSearchInput } from '../../model';
import type { FileSearchChangedFiles } from '../file-search-changed-files';
import { FileTextSearch, type TextSearchState, type TextSearchUndo } from '../FileTextSearch';
import type { FileSearchOpenText, FileSearchOpenTexts } from '../searchOpenTexts';
import { TextSearchReplaceUndo, type TextSearchUndoPrompt } from '../TextSearchReplaceUndo';

const WORKSPACE = '0123456789abcdef0123456789abcdef';
const RULES: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };

const INPUT: TextSearchInput = {
	caseSensitive: false,
	excludes: '',
	includes: '',
	only: null,
	pattern: '',
	regex: false,
	useExcludeSettings: true,
	wholeWord: false,
};

/** An open tab's text model over `text`, finding plain text as Monaco's `findMatches` does. */
function textModel(text: string): FileSearchOpenText['model'] & { edit(next: string): void } {
	let lines = text.split('\n');
	const listeners = new Set<() => void>();
	return {
		edit: (next) => {
			lines = next.split('\n');
			for (const listener of listeners) listener();
		},
		findMatches: (searchString, _editable, _regex, matchCase, _words, _capture, limit) => {
			const found = [];
			for (const [index, line] of lines.entries()) {
				const haystack = matchCase ? line : line.toLowerCase();
				const needle = matchCase ? searchString : searchString.toLowerCase();
				for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) {
					found.push({
						range: {
							endColumn: at + needle.length + 1,
							endLineNumber: index + 1,
							startColumn: at + 1,
							startLineNumber: index + 1,
						},
					});
				}
			}
			return found.slice(0, limit);
		},
		getLineContent: (lineNumber) => lines[lineNumber - 1] ?? '',
		getLineCount: () => lines.length,
		onDidChangeContent: (listener) => {
			listeners.add(listener);
			return { dispose: () => listeners.delete(listener) };
		},
		onWillDispose: () => ({ dispose: () => undefined }),
	};
}

function openText(path: string, text: string, model = textModel(text)): FileSearchOpenText {
	return {
		document: null,
		highlight: () => undefined,
		model,
		path,
	};
}

/** The files each group shows, each with where its rows start: `line:column`. */
function shown(state: TextSearchState): Record<string, string[]> {
	const files: Record<string, string[]> = {};
	for (const group of state.groups) {
		for (const file of group.files) {
			const place = group.folder === null ? `other ${file.path}` : file.path;
			files[place] = file.matches.map(({ range }) => `${range[0]}:${range[1]}`);
		}
	}
	return files;
}

function machine(
	options: { answering?: 'immediate' | 'manual'; edit?: boolean; search?: boolean } = {},
) {
	const port = new MemoryFileSessionPort({
		answering: options.answering ?? 'immediate',
		capabilities: [
			'files',
			...(options.search === false ? [] : ['files-search' as const]),
			...(options.edit === true ? ['files-edit' as const] : []),
		],
	});
	port.writeFile('/repo/a.ts', 'alpha\nbeta');
	port.writeFile('/repo/lib/b.ts', 'beta alpha');
	port.writeFile('/repo/c.ts', 'gamma');
	port.setRoot(WORKSPACE, '/repo');
	return { port, session: port.open(WORKSPACE) };
}

/** Open tabs of files whose texts stay as they are. */
function openTabs(texts: readonly FileSearchOpenText[]): FileSearchOpenTexts {
	return {
		files: () => texts.map(({ path }) => path),
		list: () => texts,
		newFiles: () => new Map(),
		subscribe: () => () => undefined,
	};
}

function textSearch(
	session: FileWorkspaceSession,
	openTexts: readonly FileSearchOpenText[] | FileSearchOpenTexts = [],
	undo: TextSearchUndo | null = null,
	changedFiles: FileSearchChangedFiles = { list: () => [], subscribe: () => () => undefined },
): FileTextSearch {
	const search = new FileTextSearch({
		changedFiles,
		dormant: false,
		input: INPUT,
		openTexts: 'list' in openTexts ? openTexts : openTabs(openTexts),
		replace: { pattern: '', preserveCase: false, shown: false },
		session,
		undo,
	});
	search.setShown(true);
	return search;
}

/** A Workspace's undo stack that only keeps what a replace pushes. */
function undoStack(session: FileWorkspaceSession) {
	const elements: FileUndoElement[] = [];
	const unused = (): never => {
		throw new Error('The test takes changes back from the element itself');
	};
	const stack: FileUndoStack = {
		canRedo: () => false,
		canUndo: () => elements.length > 0,
		newest: () => elements.at(-1) ?? null,
		push: (element) => {
			elements.push(element);
		},
		redo: unused,
		subscribe: () => () => undefined,
		undo: unused,
		undoElement: unused,
	};
	return { elements, undo: { hold: () => ({ release: () => undefined, session }), stack } };
}

/** A file's text as the disk holds it. */
async function textOf(
	port: MemoryFileSessionPort,
	session: FileWorkspaceSession,
	path: string,
): Promise<string | null> {
	const reading = session.content.read(
		{ limit: 1024 * 1024, mode: 'text', path },
		new AbortController().signal,
	);
	port.flush();
	const read = await reading;
	return read.kind === 'ok' && read.value.kind === 'text' ? read.value.text : null;
}

/** Lets the root stream and the immediate answers arrive. */
async function settle(milliseconds = 0): Promise<void> {
	await vi.advanceTimersByTimeAsync(milliseconds);
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('FileTextSearch', () => {
	it('shows the files found as they stream in and ends with the whole count', async () => {
		const { port, session } = machine({ answering: 'manual' });
		const search = textSearch(session);
		search.update({ ...INPUT, pattern: 'alpha' }, 'now');
		await settle();
		expect(search.state.phase).toBe('searching');
		// The search starts, then each file found answers as a batch of its own.
		port.flush();
		await settle();
		port.flush();
		await settle();
		// The backend's first file waits out the stream delay, then shows with the next refresh.
		expect(shown(search.state)).toEqual({});
		await settle(150 + 80);
		expect(shown(search.state)).toEqual({ '/repo/a.ts': ['0:0'] });
		expect(search.state.phase).toBe('searching');
		port.flush();
		await settle();
		port.flush();
		await settle();
		expect(search.state).toMatchObject({ fileCount: 2, phase: 'complete', resultCount: 2 });
		// Files lie in path order, a folder's own files before its subfolders' files.
		expect(shown(search.state)).toEqual({ '/repo/a.ts': ['0:0'], '/repo/lib/b.ts': ['0:5'] });
		search.dispose();
	});

	it('joins the matches of a file that come in more than one batch', async () => {
		const { port, session } = machine();
		port.writeFile('/repo/c.ts', 'alpha\nalpha alpha');
		const text = session.search.text.bind(session.search);
		// The backend may hand a file's matches in several batches, one match each here.
		vi.spyOn(session.search, 'text').mockImplementation((query, onFiles, signal) =>
			text(
				query,
				(files) => {
					for (const file of files) {
						for (const match of file.matches) onFiles([{ ...file, matches: [match] }]);
					}
				},
				signal,
			),
		);
		const search = textSearch(session);
		search.update({ ...INPUT, pattern: 'alpha' }, 'now');
		await settle(1000);
		expect(search.state).toMatchObject({ phase: 'complete', resultCount: 5 });
		expect(shown(search.state)['/repo/c.ts']).toEqual(['0:0', '1:0', '1:6']);
		search.dispose();
	});

	it('keeps the results shown until the next search finds its first and drops a stale search', async () => {
		const { port, session } = machine({ answering: 'manual' });
		const search = textSearch(session);
		search.update({ ...INPUT, pattern: 'alpha' }, 'now');
		await settle();
		while (port.flush() > 0) await settle(150);
		expect(Object.keys(shown(search.state))).toEqual(['/repo/a.ts', '/repo/lib/b.ts']);

		search.update({ ...INPUT, pattern: 'beta' }, 'now');
		await settle();
		port.flush();
		await settle();
		// The search for beta has started and found nothing yet, so the results for alpha stay.
		search.update({ ...INPUT, pattern: 'gamma' }, 'now');
		await settle();
		expect(Object.keys(shown(search.state))).toEqual(['/repo/a.ts', '/repo/lib/b.ts']);
		while (port.flush() > 0) await settle(150);
		expect(search.state).toMatchObject({
			fileCount: 1,
			phase: 'complete',
			searched: { pattern: 'gamma' },
		});
		expect(shown(search.state)).toEqual({ '/repo/c.ts': ['0:0'] });
		search.dispose();
	});

	it('answers for open tabs from their unsaved text first and drops the disk results for them', async () => {
		const { port, session } = machine({ answering: 'manual' });
		const tabs = [
			openText('/repo/a.ts', 'beta\nalpha alpha'),
			openText('/outside/notes.txt', 'an alpha outside'),
		];
		const search = textSearch(session, tabs);
		await settle();
		search.update({ ...INPUT, pattern: 'alpha' }, 'now');
		// The tabs answer as the search starts, before the backend has found anything.
		expect(shown(search.state)).toEqual({
			'/repo/a.ts': ['1:0', '1:6'],
			'other /outside/notes.txt': ['0:3'],
		});
		while (port.flush() > 0) await settle(150);
		expect(shown(search.state)).toEqual({
			'/repo/a.ts': ['1:0', '1:6'],
			'/repo/lib/b.ts': ['0:5'],
			'other /outside/notes.txt': ['0:3'],
		});
		expect(search.state).toMatchObject({ fileCount: 3, phase: 'complete', resultCount: 4 });
		search.dispose();
	});

	it("keeps an open file's rows as its text is edited, in its place and without those dismissed", async () => {
		const { session } = machine();
		const model = textModel('alpha\nalpha');
		const search = textSearch(session, [openText('/repo/a.ts', '', model)]);
		search.update({ ...INPUT, pattern: 'alpha' }, 'now');
		await settle(1000);
		const [file] = search.state.groups[0]?.files ?? [];
		if (file === undefined) throw new Error('Expected the open file first.');
		search.dismiss([{ file, rows: file.matches.slice(1) }]);
		model.edit('alpha\nalpha\nmore alpha');
		await settle(250);
		expect(shown(search.state)).toEqual({
			'/repo/a.ts': ['0:0', '2:5'],
			'/repo/lib/b.ts': ['0:5'],
		});
		model.edit('none');
		await settle(250);
		expect(shown(search.state)).toEqual({ '/repo/lib/b.ts': ['0:5'] });
		model.edit('an alpha');
		await settle(250);
		expect(Object.keys(shown(search.state))).toEqual(['/repo/a.ts', '/repo/lib/b.ts']);
		expect(search.state).toMatchObject({ fileCount: 2, resultCount: 2 });
		search.dispose();
	});

	it('finds the text of new files by their names, until their tabs close', async () => {
		const { session } = machine();
		const tabs = new Map<string, string | undefined>([['Untitled-1', undefined]]);
		let changed = (): void => undefined;
		const search = textSearch(session, {
			files: () => [...tabs.keys()],
			list: () => [...tabs.keys()].map((name) => openText(name, 'new alpha')),
			newFiles: () => tabs,
			subscribe: (listener) => {
				changed = listener;
				return () => undefined;
			},
		});
		search.update({ ...INPUT, pattern: 'alpha' }, 'now');
		await settle(1000);
		expect(shown(search.state)).toEqual({
			'/repo/a.ts': ['0:0'],
			'/repo/lib/b.ts': ['0:5'],
			'other Untitled-1': ['0:4'],
		});
		tabs.set('Untitled-1', 'new alpha');
		changed();
		expect(search.state.groups.at(-1)?.files.map(({ words }) => words)).toEqual(['new alpha']);
		// Only the open tabs' files are searched, which a new file's tab is one of.
		search.update({ ...INPUT, only: 'open-editors', pattern: 'alpha' }, 'now');
		await settle(1000);
		expect(shown(search.state)).toEqual({ 'other Untitled-1': ['0:4'] });
		tabs.delete('Untitled-1');
		changed();
		expect(search.state).toMatchObject({ fileCount: 0, resultCount: 0 });
		search.dispose();
	});

	it('searches the changed files once they are read and again as others change, until none is', async () => {
		const { session } = machine();
		const text = vi.spyOn(session.search, 'text');
		const searched = () =>
			text.mock.calls.map(([{ folders }]) => folders.flatMap(({ includes }) => includes));
		let files: readonly string[] | null = null;
		let changed: (() => void) | null = null;
		const list = (next: readonly string[]): void => {
			files = next;
			changed?.();
		};
		const search = textSearch(session, [], null, {
			list: () => files,
			subscribe: (listener) => {
				changed = listener;
				return () => {
					changed = null;
				};
			},
		});
		search.update({ ...INPUT, only: 'changed-files', pattern: 'alpha' }, 'now');
		await settle(1000);
		expect(searched()).toEqual([]);
		list(['/repo/lib/b.ts', '/repo/c.ts']);
		await settle(1000);
		list(['/repo/lib/b.ts', '/repo/c.ts']);
		list(['/repo/a.ts']);
		await settle(1000);
		expect(searched()).toEqual([['lib/b.ts', 'c.ts'], ['a.ts']]);
		const { groups } = search.state;
		list([]);
		await settle(1000);
		expect(search.state).toMatchObject({ groups, input: { only: null } });
		expect(changed).toBeNull();
		expect(text).toHaveBeenCalledTimes(2);
		search.dispose();
	});

	it('ends cancelled with what it found, or failed with why', async () => {
		const { port, session } = machine({ answering: 'manual' });
		const search = textSearch(session);
		search.update({ ...INPUT, pattern: 'alpha' }, 'now');
		await settle();
		port.flush();
		await settle();
		port.flush();
		await settle(150);
		expect(search.cancel()).toBe(true);
		expect(search.state).toMatchObject({ fileCount: 1, phase: 'cancelled' });
		expect(search.cancel()).toBe(false);
		search.dispose();

		const refused = textSearch(machine({ search: false }).session);
		refused.update({ ...INPUT, pattern: 'alpha' }, 'now');
		await settle();
		expect(refused.state).toMatchObject({
			error: { code: 'invalid-request' },
			fileCount: 0,
			phase: 'failed',
		});
		refused.dispose();
	});
	it('keeps a file that changed while Replace All read it and replaces in the rest', async () => {
		const { port, session } = machine({ answering: 'manual', edit: true });
		const { elements, undo } = undoStack(session);
		const search = textSearch(session, [], undo);
		search.update({ ...INPUT, pattern: 'alpha' }, 'now');
		await settle();
		while (port.flush() > 0) await settle(150);
		search.setReplace({ pattern: 'omega', preserveCase: false, shown: true });
		const replacing = search.replace('all', 'Workspace Edit');
		await settle();
		// Both files are read, and a.ts changes on the disk before their writes answer.
		expect(port.flush()).toBe(2);
		await settle();
		port.writeFile('/repo/a.ts', 'alpha\nbeta\ngamma');
		while (port.flush() > 0) await settle();
		expect(await replacing).toMatchObject({
			changed: ['/repo/a.ts'],
			failed: [],
			files: 1,
			occurrences: 1,
		});
		expect(await textOf(port, session, '/repo/a.ts')).toBe('alpha\nbeta\ngamma');
		expect(await textOf(port, session, '/repo/lib/b.ts')).toBe('beta omega');
		// Only the file replaced in can be taken back, and the one that changed keeps its result.
		expect(elements.map(({ resources }) => resources)).toEqual([
			[filePathKey('/repo/lib/b.ts', RULES)],
		]);
		expect(shown(search.state)).toEqual({ '/repo/a.ts': ['0:0'] });
		search.dispose();
	});

	it('takes Replace All back in the editor file alone once another of its files changed', async () => {
		const { port, session } = machine({ edit: true });
		const { elements, undo } = undoStack(session);
		const search = textSearch(session, [], undo);
		search.update({ ...INPUT, pattern: 'alpha' }, 'now');
		await settle(1000);
		search.setReplace({ pattern: 'omega', preserveCase: false, shown: true });
		await search.replace('all', 'Workspace Edit');
		port.writeFile('/repo/lib/b.ts', 'beta omega, edited');
		const [element] = elements;
		if (!(element instanceof TextSearchReplaceUndo))
			throw new Error('Replace All pushed no change');
		const prompt = {
			ask: vi.fn<TextSearchUndoPrompt['ask']>(() => Promise.resolve('all')),
			changed: vi.fn<TextSearchUndoPrompt['changed']>(),
		};
		const step = await element.undoInEditor(
			filePathKey('/repo/a.ts', RULES),
			() => true,
			prompt,
			new AbortController().signal,
		);
		// VS Code's undo service says which file changed and takes the change back in this one only.
		expect(step).toBe('part');
		expect(prompt.ask).not.toHaveBeenCalled();
		expect(prompt.changed).toHaveBeenCalledWith(['/repo/lib/b.ts']);
		expect(await textOf(port, session, '/repo/a.ts')).toBe('alpha\nbeta');
		expect(await textOf(port, session, '/repo/lib/b.ts')).toBe('beta omega, edited');
		expect(element.resources).toEqual([filePathKey('/repo/lib/b.ts', RULES)]);
		search.dispose();
	});
});
