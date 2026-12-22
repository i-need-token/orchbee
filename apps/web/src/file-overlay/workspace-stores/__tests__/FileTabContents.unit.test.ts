import { describe, expect, it } from 'vitest';

import type { CodeEditorHeldText, CodeEditorOverlayDocuments } from '../../../code-editor';
import type { FilePathRules, FileSessionRegistry } from '../../../file-session';
import type { FileTabSearchEditor, FileTabSearchResults } from '../file-tab-search-editor';
import type { FileTabTextDocument } from '../file-tab-text-document';
import { FileOverlayRegistry } from '../FileOverlayRegistry';
import { FileTabContents } from '../FileTabContents';

const RULES: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };
const VIEW_STATE = {
	contributionsState: {},
	cursorState: [],
	viewState: {
		firstPosition: { column: 1, lineNumber: 9 },
		firstPositionDeltaTop: 0,
		scrollLeft: 0,
	},
};

function heldText(text: string): CodeEditorHeldText {
	return {
		bom: false,
		chosenEncoding: null,
		deleted: false,
		encoding: 'utf8',
		lineBreak: 'lf',
		text,
		version: null,
	};
}

type FakeState =
	| {
			readonly deleted: boolean;
			readonly kind: 'text';
			readonly model?: unknown;
			readonly unsaved: boolean;
	  }
	| { readonly kind: 'error' | 'loading' };

/** The model of a text whose first line names no tab. */
const EMPTY_MODEL = {
	getValueInRange: () => '',
	onDidChangeContent: () => ({ dispose: () => undefined }),
};

/** A text document whose read the test answers. */
class FakeDocument {
	public edits: CodeEditorHeldText | null = null;
	public readonly restored: CodeEditorHeldText[] = [];
	public wasLetGo = false;
	private readonly listeners = new Set<() => void>();
	private state: FakeState = { kind: 'loading' };

	public readonly getState = (): FakeState => this.state;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	public held(): CodeEditorHeldText | null {
		return this.edits;
	}

	public restore(text: CodeEditorHeldText): void {
		this.restored.push(text);
		this.settle({ deleted: text.deleted, kind: 'text', model: EMPTY_MODEL, unsaved: true });
	}

	public settle(state: FakeState): void {
		this.state = state;
		for (const listener of this.listeners) listener();
	}
}

const SEARCH_EDITOR = {
	kind: 'search-editor',
	number: 1,
	search: {
		caseSensitive: false,
		contextLines: 1,
		excludes: '',
		includes: '',
		only: null,
		pattern: 'a',
		regex: false,
		showDetails: false,
		useExcludeSettings: true,
		wholeWord: false,
	},
} as const;

/** A search editor that notes the results it was given last, and whether it went. */
class FakeSearchEditor implements FileTabSearchEditor {
	public disposed = false;
	public readonly codec = { decode: (text: string) => text, encode: (text: string) => text };
	public readonly fileName = 'Search.code-search';
	public readonly focus = () => false;
	public readonly render = () => null;
	public results: unknown = null;

	public attach({ document }: FileTabSearchResults): void {
		this.results = document;
	}

	public dispose(): void {
		this.disposed = true;
	}
}

type FakeLease = ReturnType<FileSessionRegistry['hold']>;

/** The Session's terminals, whose sessions the fake documents hold without reading through them. */
class FakeSessions {
	private readonly listeners = new Set<() => void>();
	private readonly open: Set<string>;
	private readonly terminals = new Map<FakeLease, string | null>();

	public constructor(terminals: readonly string[] = []) {
		this.open = new Set(terminals);
	}

	public readonly has = (terminal: string): boolean => this.open.has(terminal);

	public readonly hold = (terminal: string | null): FakeLease => {
		const lease = { release: () => undefined } as unknown as FakeLease;
		this.terminals.set(lease, terminal);
		return lease;
	};

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	/** The terminal whose session a lease holds; null for the Workspace's own. */
	public terminalOf(lease: FakeLease): string | null {
		return this.terminals.get(lease) ?? null;
	}

	/** Closes a terminal, and lets what follows the Session take it in. */
	public async close(terminal: string): Promise<void> {
		this.open.delete(terminal);
		for (const listener of this.listeners) listener();
		await new Promise((resolve) => setTimeout(resolve, 0));
	}
}

const FILE = { kind: 'file', resource: { key: '/w/a', path: '/w/a' } } as const;
const CHANGE = {
	kind: 'change',
	left: { ...FILE, kind: 'git', ref: 'HEAD', repository: '/w' },
	right: FILE,
	title: 'a (Working Tree)',
} as const;
const COMPARISON = {
	kind: 'change',
	left: { kind: 'file', resource: { key: '/w/left', path: '/w/left' } },
	right: FILE,
	title: 'left ↔ a',
} as const;

const LIST = {
	group: 'workingTree',
	kind: 'multi-diff',
	repository: '/w',
	reveal: null,
	title: 'w',
} as const;

/** One overlay's content, whose documents the test attaches as the code editor loads. */
function createContents(searchEditor = new FakeSearchEditor(), sessions = new FakeSessions()) {
	const documents = new Map<string, FakeDocument>();
	/** The terminal each move of some documents took them to, null for the Workspace's own session. */
	const moves: (string | null)[] = [];
	const shared = new Map<string, { readonly document: FakeDocument; holds: number }>();
	const left = new Map<string, unknown>();
	const viewStates = {
		current: (key: string) => left.get(key),
		follow: (key: string, other: string) => left.set(key, left.get(other)),
		set: (key: string, state: unknown) => left.set(key, state),
	};
	const open = (key: string) => {
		const held = shared.get(key) ?? { document: new FakeDocument(), holds: 0 };
		held.holds += 1;
		shared.set(key, held);
		const { document } = held;
		documents.set(key, document);
		const release = (): void => {
			held.holds -= 1;
			if (held.holds === 0) shared.delete(key);
		};
		return { document, kind: 'text', release, viewStateKey: key, viewStates };
	};
	const store = new FileOverlayRegistry().store('w');
	const contents = new FileTabContents(store, sessions, () => searchEditor);
	const attach = (): void =>
		contents.attach(
			(lease) =>
				({
					dispose: () => undefined,
					move: () => moves.push(sessions.terminalOf(lease())),
					open: ({ key }: { readonly key: string }) => open(key),
					openUntitled: open,
				}) as unknown as CodeEditorOverlayDocuments,
		);
	const row = () => store.state.getState().tabs.tabs.map(({ id, unsaved }) => ({ id, unsaved }));
	return { attach, contents, documents, left, moves, open, row, store };
}

describe('FileTabContents', () => {
	it('brings tabs back with their unsaved edits, which wait for the documents and leave with the tab again', () => {
		const { attach, contents, documents, left, row, store } = createContents();
		const file = {
			active: false,
			asText: false,
			index: 0,
			input: { kind: 'file', resource: { key: '/w/a', path: '/w/a' } },
			sticky: false,
			text: heldText('edited'),
			viewState: VIEW_STATE,
		};
		const untitled = {
			active: true,
			asText: false,
			index: 1,
			input: { kind: 'untitled', name: 'Untitled-1' },
			sticky: false,
			text: heldText('new'),
			viewState: null,
		};
		for (const edits of [file, untitled, { ...file, text: null }]) contents.restoreEdits(edits);
		expect(row()).toEqual([
			{ id: 'file:/w/a', unsaved: true },
			{ id: 'untitled:Untitled-1', unsaved: true },
		]);
		expect(store.state.getState()).toMatchObject({
			mode: { kind: 'pip' },
			tabs: { activeId: 'untitled:Untitled-1' },
		});
		expect(contents.heldEdits('file:/w/a')).toEqual(file);

		attach();
		expect(documents.get('/w/a')?.restored).toEqual([file.text]);
		expect(documents.get('Untitled-1')?.restored).toEqual([untitled.text]);
		expect(left.get('/w/a')).toEqual(VIEW_STATE);

		const document = documents.get('/w/a');
		if (document === undefined) throw new Error('The tab holds no document.');
		document.edits = heldText('edited more');
		expect(contents.heldEdits('file:/w/a')).toEqual({ ...file, text: document.edits });
		document.wasLetGo = true;
		expect(contents.heldEdits('file:/w/a')).toBeNull();
	});

	it("keeps the edits only a change holds for its file's own tab", () => {
		const { attach, contents, documents, store } = createContents();
		attach();
		store.dispatch({ input: CHANGE, preview: false, type: 'file-opened' });
		const document = documents.get('/w/a');
		if (document === undefined) throw new Error('The tab holds no document.');
		document.edits = heldText('edited');
		const id = store.state.getState().tabs.activeId ?? '';
		expect(contents.heldEdits(id)).toEqual({
			active: false,
			asText: true,
			index: 1,
			input: FILE,
			sticky: false,
			text: document.edits,
			viewState: null,
		});

		store.dispatch({ input: FILE, preview: false, type: 'file-opened' });
		expect(contents.heldEdits(id)).toBeNull();
	});

	it("brings the edits only a change holds to its moved file's own tab", () => {
		const { attach, contents, documents, row, store } = createContents();
		attach();
		store.dispatch({ input: CHANGE, preview: false, type: 'file-opened' });
		const before = documents.get('/w/a');
		if (before === undefined) throw new Error('The tab holds no document.');
		before.edits = heldText('edited');
		before.settle({ deleted: false, kind: 'text', unsaved: true });

		contents.retarget([{ from: '/w/a', to: '/w/b' }], RULES, undefined);
		expect(row().at(1)).toEqual({ id: 'file:/w/b', unsaved: true });
		documents.get('/w/b')?.settle({ kind: 'error' });
		expect(documents.get('/w/b')?.restored).toEqual([before.edits]);
	});

	it("keeps the edits to a comparison's sides in their files' own tabs, which stay as it goes", () => {
		const { attach, contents, documents, row, store } = createContents();
		attach();
		store.dispatch({ input: COMPARISON, preview: false, type: 'file-opened' });
		const comparison = store.state.getState().tabs.activeId ?? '';
		const [left, right] = ['/w/left', '/w/a'].map((key) => documents.get(key));
		if (left === undefined || right === undefined) throw new Error('A side has no document.');
		for (const [document, text] of [
			[left, 'left'],
			[right, 'right'],
		] as const) {
			document.edits = heldText(text);
			document.settle({ deleted: false, kind: 'text', unsaved: true });
		}
		expect(row()).toEqual([
			{ id: comparison, unsaved: true },
			{ id: 'file:/w/left', unsaved: true },
		]);
		expect(store.state.getState().tabs.activeId).toBe(comparison);

		contents.retarget([{ from: '/w/left', to: '/w/moved' }], RULES, undefined);
		store.dispatch({ ids: [comparison], type: 'tabs-discarded' });
		expect(row()).toEqual([
			{ id: 'file:/w/a', unsaved: true },
			{ id: 'file:/w/moved', unsaved: true },
		]);
		expect(contents.textDocument('file:/w/a')).toBe(right);
		documents.get('/w/moved')?.settle({ kind: 'error' });
		expect(documents.get('/w/moved')?.restored).toEqual([left.edits]);
	});

	it("keeps the edits to a file in a list of changes in the file's own tab, each time it takes some", () => {
		const { attach, contents, open, row, store } = createContents();
		attach();
		store.dispatch({ input: LIST, preview: true, type: 'file-opened' });
		const list = store.state.getState().tabs.activeId ?? '';
		const { document } = open('/w/a');
		contents.followListed(list, FILE, document as unknown as FileTabTextDocument);
		document.settle({ deleted: false, kind: 'text', model: EMPTY_MODEL, unsaved: false });
		expect(row()).toEqual([{ id: list, unsaved: false }]);

		for (let edits = 0; edits < 2; edits += 1) {
			document.settle({ deleted: false, kind: 'text', model: EMPTY_MODEL, unsaved: true });
			expect(row()).toEqual([
				{ id: list, unsaved: false },
				{ id: 'file:/w/a', unsaved: true },
			]);
			expect(store.state.getState().tabs.activeId).toBe(list);
			expect(contents.textDocument('file:/w/a')).toBe(document);

			store.dispatch({ ids: ['file:/w/a'], type: 'tabs-discarded' });
			document.settle({ deleted: false, kind: 'text', model: EMPTY_MODEL, unsaved: false });
		}
	});

	it('keeps the edits and the place of a moved file that cannot be read where it went', () => {
		const { attach, contents, documents, left, row, store } = createContents();
		attach();
		store.dispatch({ input: FILE, preview: false, type: 'file-opened' });
		const before = documents.get('/w/a');
		if (before === undefined) throw new Error('The tab holds no document.');
		before.edits = heldText('edited');
		before.settle({ deleted: false, kind: 'text', unsaved: true });
		left.set('/w/a', VIEW_STATE);

		contents.retarget([{ from: '/w/a', to: '/w/b' }], RULES, undefined);
		expect(contents.heldEdits('file:/w/b')).toMatchObject({
			text: before.edits,
			viewState: VIEW_STATE,
		});
		documents.get('/w/b')?.settle({ kind: 'error' });
		expect(documents.get('/w/b')?.restored).toEqual([before.edits]);
		expect(row()).toEqual([{ id: 'file:/w/b', unsaved: true }]);
	});

	it('moves a tab to the file another Client moved its content to, with its unsaved edits', () => {
		const { attach, contents, documents, row, store } = createContents();
		attach();
		store.dispatch({ input: FILE, preview: false, type: 'file-opened' });
		const before = documents.get('/w/a');
		if (before === undefined) throw new Error('The tab holds no document.');
		before.edits = heldText('edited');
		before.settle({ deleted: false, kind: 'text', unsaved: true });

		const moved = { kind: 'file', resource: { key: '/w/b', path: '/w/b' } } as const;
		contents.retargetTabs([{ id: 'file:/w/a', input: moved }], undefined);
		expect(contents.heldEdits('file:/w/b')).toMatchObject({ text: before.edits });
		documents.get('/w/b')?.settle({ kind: 'error' });
		expect(documents.get('/w/b')?.restored).toEqual([before.edits]);
		expect(row()).toEqual([{ id: 'file:/w/b', unsaved: true }]);
	});

	it("keeps what the tabs of a closed terminal hold on the Workspace's machine, where only its scope goes", async () => {
		const sessions = new FakeSessions(['one']);
		const { attach, contents, documents, moves, row, store } = createContents(undefined, sessions);
		attach();
		store.dispatch({ input: FILE, preview: false, terminal: 'one', type: 'file-opened' });
		const document = documents.get('/w/a');
		document?.settle({ deleted: false, kind: 'text', unsaved: true });
		expect(contents.getScope()).not.toBe(contents.getDocuments());

		await sessions.close('one');
		expect(contents.terminalOf('file:/w/a')).toBeNull();
		expect(contents.getScope()).toBe(contents.getDocuments());
		expect(contents.textDocument('file:/w/a')).toBe(document);
		expect(row()).toEqual([{ id: 'file:/w/a', unsaved: true }]);
		expect(moves).toEqual([]);
	});

	it("moves another machine's files to a terminal still open there, and never to the Workspace's session", async () => {
		const sessions = new FakeSessions(['one', 'two', 'elsewhere']);
		const { attach, contents, documents, moves, store } = createContents(undefined, sessions);
		attach();
		for (const [machine, terminal, path] of [
			['other', 'elsewhere', '/w/c'],
			['box', 'two', '/w/b'],
			['box', 'one', '/w/a'],
		] as const) {
			const input = { kind: 'file', resource: { key: path, path } } as const;
			store.dispatch({ input, machine, preview: false, terminal, type: 'file-opened' });
		}
		const { activeId } = store.state.getState().tabs;
		const document = documents.get('/w/a');

		const terminals = (): readonly (string | undefined)[] =>
			store.state.getState().tabs.tabs.map(({ terminal }) => terminal);

		await sessions.close('two');
		expect(terminals()).toEqual(['elsewhere', 'one', 'one']);
		expect(moves).toEqual(['one']);
		// The last one there leaves nothing to go through, which its session then says.
		await sessions.close('one');
		expect(terminals()).toEqual(['elsewhere', 'one', 'one']);
		expect(moves).toEqual(['one', 'one']);
		expect(contents.textDocument(activeId ?? '')).toBe(document);
	});

	it('keeps a search editor going in the tab of the file it was saved as, and where that file moves', () => {
		const searchEditor = new FakeSearchEditor();
		const { attach, contents, documents, row, store } = createContents(searchEditor);
		attach();
		store.dispatch({ input: SEARCH_EDITOR, preview: false, type: 'file-opened' });
		const newResults = searchEditor.results;
		expect(newResults).not.toBeNull();

		const saved = { key: '/w/a.code-search', path: '/w/a.code-search' };
		contents.savedAs('search-editor:1', saved, 'utf8');
		expect(row()).toEqual([{ id: 'search-file:/w/a.code-search', unsaved: false }]);
		const results = documents.get('/w/a.code-search');
		if (results === undefined) throw new Error('The tab holds no document.');
		expect(searchEditor.results).toBe(results);
		results.edits = heldText('# Query: a');
		results.settle({ deleted: false, kind: 'text', unsaved: true });

		contents.retarget([{ from: '/w/a.code-search', to: '/w/b.code-search' }], RULES, undefined);
		expect(row()).toEqual([{ id: 'search-file:/w/b.code-search', unsaved: true }]);
		expect(documents.get('/w/b.code-search')?.restored).toEqual([results.edits]);
		expect(searchEditor.results).toBe(documents.get('/w/b.code-search'));
		expect(searchEditor.disposed).toBe(false);

		store.dispatch({ ids: ['search-file:/w/b.code-search'], type: 'tabs-discarded' });
		expect(searchEditor.disposed).toBe(true);
	});
});
