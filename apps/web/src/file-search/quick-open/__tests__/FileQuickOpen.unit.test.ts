import { createOrchbeeIntl } from '@orchbee/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	FileSessionRegistry,
	filePathKey,
	MemoryFileSessionPort,
	type FilePathRules,
	type FileSessionPort,
} from '../../../file-session';
import type { FileSearchOpenText } from '../../text-search';
import { FileQuickOpen } from '../FileQuickOpen';
import type { QuickOpenEntry, QuickOpenUpdate } from '../quick-open-rows';

type QuickOpenOptions = ConstructorParameters<typeof FileQuickOpen>[0];
type PickRequest = Parameters<QuickOpenOptions['picker']['pick']>[0];
type PickOutcome = Awaited<ReturnType<QuickOpenOptions['picker']['pick']>>;

// Workspace identities are 32 hexadecimal digits, which the saved history holds to.
const WORKSPACE = '0123456789abcdef0123456789abcdef';
const RULES: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };
const intl = createOrchbeeIntl('en-US');

/** The quick input as Quick Open drives it: the text typed, the rows shown and the row chosen. */
class Picker {
	rows: QuickOpenUpdate | null = null;
	#request: PickRequest | null = null;
	#settle: ((outcome: PickOutcome) => void) | null = null;
	#text: AbortController | null = null;

	readonly pick = (request: PickRequest): Promise<PickOutcome> =>
		new Promise((resolve) => {
			this.#request = request;
			this.#settle = (outcome) => {
				this.#text?.abort();
				this.#request = null;
				resolve(outcome);
			};
			request.signal.addEventListener('abort', () => this.#settle?.({ kind: 'cancelled' }), {
				once: true,
			});
			this.type('');
		});

	get showing(): boolean {
		return this.#request !== null;
	}

	type(text: string): void {
		const request = this.#request;
		if (request === null) throw new Error('Quick Open is not showing.');
		this.#text?.abort();
		const typing = new AbortController();
		this.#text = typing;
		request.provide(
			text,
			(update) => {
				if (!typing.signal.aborted) this.rows = update;
			},
			typing.signal,
		);
	}

	choose(label: string): void {
		const item = this.rows?.entries.find((entry) => entry.kind === 'item' && entry.label === label);
		if (item?.kind !== 'item') throw new Error(`No row is labelled ${label}.`);
		this.#settle?.({ kind: 'accepted', value: item.value });
	}

	press(label: string, buttonId: string): void {
		const row = this.rows?.entries.find((entry) => entry.label === label);
		const pressed = row?.kind === 'separator' ? row.actions : row;
		if (pressed === undefined) throw new Error(`No row labelled ${label} has buttons.`);
		this.#request?.onButton(pressed.value, buttonId);
	}

	pressField(): void {
		this.#request?.onFieldButton();
	}
}

/** The rows shown, a separator as its label after a dash. */
function shown(picker: Picker): string[] {
	return (picker.rows?.entries ?? []).map((entry) =>
		entry.kind === 'separator' ? `- ${entry.label ?? ''}` : entry.label,
	);
}

function memoryStorage(): QuickOpenOptions['storage'] {
	const items = new Map<string, string>();
	return {
		getItem: (key) => items.get(key) ?? null,
		scopeOf: () => ({ machine: 'local', session: 'default' }),
		setItem: (key, value) => {
			items.set(key, value);
		},
	};
}

/**
 * A machine whose Workspace's root is `/repo`, with the paths its search lists and the paths typed
 * that it stated, one by one.
 */
function machine() {
	const port = new MemoryFileSessionPort({ capabilities: ['files', 'files-search'] });
	for (const path of ['/repo/src/alpha.ts', '/repo/lib/alphabet.ts', '/repo/src/beta.ts']) {
		port.writeFile(path, '');
	}
	port.writeFile('/outside/notes.txt', '');
	port.setRoot(WORKSPACE, '/repo');
	const listed: string[] = [];
	const stated: string[] = [];
	const watched: FileSessionPort = {
		capabilities: port.capabilities,
		folderOf: (id) => port.folderOf(id),
		has: () => true,
		machineOf: () => 'local',
		session: null,
		subscribe: () => () => undefined,
		open: (workspaceId) => {
			const session = port.open(workspaceId);
			return {
				...session,
				search: {
					list: (query) => {
						listed.push(...query.folders);
						return session.search.list(query);
					},
					statTyped: (path, signal) => {
						stated.push(path);
						return session.search.statTyped(path, signal);
					},
					text: (query, onFiles, signal) => session.search.text(query, onFiles, signal),
				},
			};
		},
	};
	return { listed, port, sessions: new FileSessionRegistry(watched), stated };
}

/** An open tab whose text finds plain text without regard to case, as Monaco's models do. */
function openText(path: string, text: string): FileSearchOpenText {
	const lines = text.split('\n');
	return {
		document: null,
		highlight: () => undefined,
		model: {
			findMatches: (found) =>
				lines.flatMap((line, index) => {
					const at = line.toLowerCase().indexOf(found.toLowerCase());
					if (at === -1) return [];
					const range = {
						endColumn: at + found.length + 1,
						endLineNumber: index + 1,
						startColumn: at + 1,
						startLineNumber: index + 1,
					};
					return [{ range }];
				}),
			getLineContent: (lineNumber) => lines[lineNumber - 1] ?? '',
			getLineCount: () => lines.length,
			onDidChangeContent: () => ({ dispose: () => undefined }),
			onWillDispose: () => ({ dispose: () => undefined }),
		},
		path,
	};
}

function openTexts(...texts: readonly FileSearchOpenText[]): QuickOpenOptions['openTexts'] {
	return () => ({
		files: () => texts.map(({ path }) => path),
		list: () => texts,
		newFiles: () => new Map(),
		subscribe: () => () => undefined,
	});
}

function quickOpen(
	sessions: FileSessionRegistry,
	picker: Picker,
	overrides: Partial<QuickOpenOptions> = {},
): FileQuickOpen {
	return new FileQuickOpen({
		activePath: () => null,
		canGoToLine: () => false,
		goToLine: () => undefined,
		keysOf: () => undefined,
		openTexts: openTexts(),
		picker,
		searchActions: () => undefined,
		sessions,
		storage: undefined,
		unsaved: () => false,
		...overrides,
	});
}

function ignoreBackground(): void {
	// These tests open nothing in the background.
}

function resource(path: string) {
	return { key: filePathKey(path, RULES), path };
}

/** Lets the session report the root, the list load and the delays run out. */
async function settle(): Promise<void> {
	await vi.advanceTimersByTimeAsync(1_000);
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('FileQuickOpen', () => {
	it('lists the recently opened files before the file results and grants what it found past the search', async () => {
		const { port, sessions } = machine();
		const picker = new Picker();
		const files = quickOpen(sessions, picker);
		files.record(WORKSPACE, resource('/outside/notes.txt'));
		files.record(WORKSPACE, resource('/repo/src/alpha.ts'));

		const fromHistory = files.show(WORKSPACE, intl, ignoreBackground);
		await settle();
		expect(shown(picker)).toEqual(['- recently opened', 'alpha.ts', 'notes.txt']);
		expect(port.openWorkspaces()).toEqual([WORKSPACE]);

		// A file the history lists appears once, under the history.
		picker.type('alpha');
		await settle();
		expect(shown(picker)).toEqual([
			'- recently opened',
			'alpha.ts',
			'- file results',
			'alphabet.ts',
		]);

		picker.type('notes');
		await settle();
		expect(shown(picker)).toEqual(['- recently opened', 'notes.txt']);
		picker.choose('notes.txt');
		await expect(fromHistory).resolves.toEqual({
			granted: true,
			kind: 'file',
			range: null,
			resource: resource('/outside/notes.txt'),
			workspaceId: WORKSPACE,
		});
		expect(port.openWorkspaces()).toEqual([]);

		const found = files.show(WORKSPACE, intl, ignoreBackground);
		picker.type('alphabet:12:3');
		await settle();
		picker.choose('alphabet.ts');
		await expect(found).resolves.toEqual({
			granted: false,
			kind: 'file',
			range: { endColumn: 3, endLineNumber: 12, startColumn: 3, startLineNumber: 12 },
			resource: resource('/repo/lib/alphabet.ts'),
			workspaceId: WORKSPACE,
		});
	});

	it('states a path typed past the root alone and lists nothing but the root', async () => {
		const { listed, sessions, stated } = machine();
		const picker = new Picker();
		const shownFile = quickOpen(sessions, picker).show(WORKSPACE, intl, ignoreBackground);
		await settle();

		picker.type('/outside/notes.txt');
		await settle();
		expect(shown(picker)).toEqual(['- file results', 'notes.txt']);
		expect(stated).toEqual(['/outside/notes.txt']);
		expect(listed).toEqual(['/repo']);

		picker.choose('notes.txt');
		await expect(shownFile).resolves.toMatchObject({
			granted: true,
			resource: resource('/outside/notes.txt'),
		});
	});

	it('offers typed text that is a link alone, unless it is no link to open', async () => {
		const { sessions } = machine();
		const picker = new Picker();
		const opened = quickOpen(sessions, picker).show(WORKSPACE, intl, ignoreBackground);
		await settle();

		for (const typed of ['https://example.com/a?b#c', 'mailto://a@example.com', 'file://host/a']) {
			picker.type(` ${typed} `);
			expect(shown(picker)).toEqual(['Open Link']);
			expect(picker.rows?.entries[0]).toMatchObject({
				description: typed,
				value: { link: { address: typed, kind: 'address' } },
			});
		}
		for (const typed of [
			'https:///a',
			'https://a b',
			'JavaScript://a',
			'file:////a',
			'x1://a\\b',
		]) {
			picker.type(typed);
			expect(shown(picker)).toEqual(['Invalid Link']);
			expect(picker.rows?.entries[0]).toMatchObject({ completes: typed });
		}
		for (const typed of ['c://alpha.ts', 'al pha://ts', 'https:alpha.ts']) {
			picker.type(typed);
			await settle();
			expect(shown(picker)).not.toContain('Open Link');
			expect(shown(picker)).not.toContain('Invalid Link');
		}

		picker.type('file:///outside/my%20notes.txt#L3');
		picker.choose('Open Link');
		await expect(opened).resolves.toEqual({
			kind: 'link',
			link: { fragment: 'L3', kind: 'file', path: '/outside/my notes.txt' },
			workspaceId: WORKSPACE,
		});
	});

	it('hands a typed > to Action search and a typed : to Go to Line', async () => {
		const { sessions } = machine();
		const picker = new Picker();
		const searchActions = vi.fn<() => void>();
		const goToLine = vi.fn<(text: string) => void>();
		let editor = false;
		const files = quickOpen(sessions, picker, {
			canGoToLine: () => editor,
			goToLine,
			searchActions,
		});

		const actions = files.show(WORKSPACE, intl, ignoreBackground);
		picker.type('>');
		await expect(actions).resolves.toBeNull();
		expect(searchActions).toHaveBeenCalledOnce();

		const line = files.show(WORKSPACE, intl, ignoreBackground);
		await settle();
		picker.type(':12');
		await settle();
		expect(picker.rows).toEqual({
			empty: 'Open a text editor first to go to a line.',
			entries: [],
			keepActive: false,
		});
		expect(picker.showing).toBe(true);
		editor = true;
		picker.type(':12');
		await expect(line).resolves.toBeNull();
		expect(goToLine).toHaveBeenCalledExactlyOnceWith('12');
	});

	it('lists the prefixes after a typed ? and goes on to one typed after it', async () => {
		const { sessions } = machine();
		const picker = new Picker();
		const files = quickOpen(sessions, picker);
		void files.show(WORKSPACE, intl, ignoreBackground);
		await settle();

		picker.type('?');
		expect(picker.rows?.entries).toMatchObject([
			{ accessibleName: '…, Go to File', completes: '', label: '…' },
			{ accessibleName: ':, Go to Line/Column', completes: ':', label: ':' },
			{ accessibleName: '::, Go to Offset', completes: '::', label: '::' },
			{ accessibleName: '%, Search for Text', completes: '%', label: '%' },
			{ accessibleName: '>, Search Actions', completes: '>', label: '>' },
		]);
		expect(files.textForFiles()).toBe('');

		picker.type('?%');
		expect(picker.rows).toMatchObject({ entries: [], text: '%' });
		picker.type('alpha');
		expect(files.textForFiles()).toBeNull();
	});

	it('finds text after a typed %, what the open tabs hold first and the rest from the disk', async () => {
		const { port, sessions } = machine();
		port.writeFile('/repo/lib/alphabet.ts', 'one needle\nno more');
		port.writeFile('/repo/src/alpha.ts', 'the needle on the disk');
		port.writeFile('/repo/src/beta.ts', '  a needle in the disk’s text');
		const picker = new Picker();
		const files = quickOpen(sessions, picker, {
			activePath: () => '/repo/src/gamma.ts',
			// An open tab answers for its file, which the disk then does not.
			openTexts: openTexts(
				openText('/repo/src/alpha.ts', 'edited away'),
				openText('/repo/src/delta.ts', 'a Needle'),
				openText('/repo/src/gamma.ts', 'unsaved needle'),
			),
		});
		const found = files.show(WORKSPACE, intl, ignoreBackground);
		await settle();

		picker.type('%');
		expect(shown(picker)).toEqual([]);
		expect(picker.rows?.empty).toBe('Enter a term to search for across your files.');
		await settle();
		picker.type('%needle');
		expect(shown(picker)).toEqual(['- gamma.ts', 'unsaved needle', '- delta.ts', 'a Needle']);
		expect(picker.rows?.busy).toBe(true);
		await settle();
		expect(shown(picker)).toEqual([
			'- gamma.ts',
			'unsaved needle',
			'- delta.ts',
			'a Needle',
			'- alphabet.ts',
			'one needle',
			'- beta.ts',
			'a needle in the disk’s text',
		]);
		expect(picker.rows?.entries.at(-1)).toMatchObject({
			accessibleName: 'Match at location 1:5 - a needle in the disk’s text',
			highlights: { label: [[2, 8]] },
		});

		picker.choose('a needle in the disk’s text');
		await expect(found).resolves.toEqual({
			granted: false,
			kind: 'file',
			range: { endColumn: 11, endLineNumber: 1, startColumn: 5, startLineNumber: 1 },
			resource: resource('/repo/src/beta.ts'),
			workspaceId: WORKSPACE,
		});

		const none = files.show(WORKSPACE, intl, ignoreBackground);
		picker.type('%nowhere');
		await settle();
		expect(picker.rows).toMatchObject({ empty: 'No matching results', entries: [] });
		picker.type('>');
		await none;
	});

	it('goes on in the Search view past ten matches of a file and thirty files', async () => {
		const { port, sessions } = machine();
		const lines = (count: number) =>
			Array.from({ length: count }, (_, index) => `needle ${index + 1}`).join('\n');
		port.writeFile('/repo/a.ts', lines(11));
		for (let file = 10; file < 41; file += 1) port.writeFile(`/repo/b/${file}.ts`, 'needle');
		const picker = new Picker();
		const files = quickOpen(sessions, picker);
		const more = files.show(WORKSPACE, intl, ignoreBackground);
		await settle();
		picker.type('%needle');
		await settle();
		const rows: readonly QuickOpenEntry[] = picker.rows?.entries ?? [];
		expect(rows.slice(0, 12).map(({ label }) => label)).toEqual([
			'a.ts',
			...Array.from({ length: 10 }, (_, index) => `needle ${index + 1}`),
			'More',
		]);
		expect(
			rows.filter(({ kind, label }) => kind === 'separator' && label !== undefined),
		).toHaveLength(30);
		expect(rows.slice(-2)).toMatchObject([{ kind: 'separator' }, { label: 'See More Files' }]);
		picker.choose('More');
		await expect(more).resolves.toEqual({
			at: { file: resource('/repo/a.ts').key, row: '10:0:10:6 needle' },
			kind: 'search-view',
			pattern: 'needle',
			workspaceId: WORKSPACE,
		});

		const moreFiles = files.show(WORKSPACE, intl, ignoreBackground);
		await settle();
		picker.type('%needle');
		await settle();
		picker.choose('See More Files');
		await expect(moreFiles).resolves.toMatchObject({
			at: { file: resource('/repo/b/39.ts').key, row: null },
			kind: 'search-view',
		});

		const file = files.show(WORKSPACE, intl, ignoreBackground);
		await settle();
		picker.type('%needle');
		await settle();
		picker.press('a.ts', 'open-file');
		await expect(file).resolves.toMatchObject({
			kind: 'file',
			range: null,
			resource: resource('/repo/a.ts'),
		});

		const box = files.show(WORKSPACE, intl, ignoreBackground);
		await settle();
		picker.type('%needle');
		picker.pressField();
		await expect(box).resolves.toMatchObject({ at: null, kind: 'search-view', pattern: 'needle' });
	});

	it('keeps each history on the device until a file leaves it or its Workspace goes', async () => {
		const { sessions } = machine();
		const storage = memoryStorage();
		const picker = new Picker();
		const first = quickOpen(sessions, picker, { storage });
		first.retain(new Set([WORKSPACE]));
		first.record(WORKSPACE, resource('/outside/notes.txt'));
		first.record(WORKSPACE, resource('/repo/src/alpha.ts'));

		const removing = first.show(WORKSPACE, intl, ignoreBackground);
		await settle();
		picker.press('notes.txt', 'remove');
		expect(shown(picker)).toEqual(['- recently opened', 'alpha.ts']);
		picker.type('notes');
		await settle();
		expect(shown(picker)).toEqual([]);
		picker.type('>');
		await removing;

		const next = quickOpen(sessions, picker, { storage });
		void next.show(WORKSPACE, intl, ignoreBackground);
		await settle();
		expect(shown(picker)).toEqual(['- recently opened', 'alpha.ts']);
		picker.type('>');
		await settle();

		first.retain(new Set());
		void quickOpen(sessions, picker, { storage }).show(WORKSPACE, intl, ignoreBackground);
		await settle();
		expect(shown(picker)).toEqual([]);
	});

	it('finds the rows again under a root that moves while it shows', async () => {
		const { port, sessions } = machine();
		port.writeFile('/worktree/src/alpha-two.ts', '');
		const picker = new Picker();
		const files = quickOpen(sessions, picker);
		files.record(WORKSPACE, resource('/repo/src/alpha.ts'));
		void files.show(WORKSPACE, intl, ignoreBackground);
		picker.type('alpha');
		await settle();
		expect(shown(picker)).toEqual([
			'- recently opened',
			'alpha.ts',
			'- file results',
			'alphabet.ts',
		]);

		// Another tree puts the files opened under the one before away.
		port.setRoot(WORKSPACE, '/worktree');
		await settle();
		expect(shown(picker)).toEqual(['- file results', 'alpha-two.ts']);
	});
});
