import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	filePathKey,
	MemoryFileSessionPort,
	type FilePathRules,
	type FileWorkspaceSession,
} from '../../../file-session';
import type { TextSearchInput } from '../../model';
import { FileTextSearch, type TextSearchState } from '../FileTextSearch';
import type { FileSearchOpenText } from '../searchOpenTexts';

const WORKSPACE = '0123456789abcdef0123456789abcdef';
const RULES: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };

const INPUT: TextSearchInput = {
	caseSensitive: false,
	excludes: '',
	includes: '',
	pattern: '',
	regex: false,
	useExcludeSettings: true,
	wholeWord: false,
};

/** An open tab's text model over `text`, finding plain text as Monaco's `findMatches` does. */
function textModel(text: string): FileSearchOpenText['model'] {
	const lines = text.split('\n');
	return {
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
	};
}

function openText(path: string, text: string): FileSearchOpenText {
	return { model: textModel(text), resource: { key: filePathKey(path, RULES), path } };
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

function machine(options: { answering?: 'immediate' | 'manual'; search?: boolean } = {}) {
	const port = new MemoryFileSessionPort({
		answering: options.answering ?? 'immediate',
		capabilities: options.search === false ? ['files'] : ['files', 'files-search'],
	});
	port.writeFile('/repo/a.ts', 'alpha\nbeta');
	port.writeFile('/repo/lib/b.ts', 'beta alpha');
	port.writeFile('/repo/c.ts', 'gamma');
	port.setRoot(WORKSPACE, '/repo');
	return { port, session: port.open(WORKSPACE) };
}

function textSearch(
	session: FileWorkspaceSession,
	openTexts: readonly FileSearchOpenText[] = [],
): FileTextSearch {
	return new FileTextSearch({ input: INPUT, openTexts: () => openTexts, session, shown: true });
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
});
