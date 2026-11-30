import { describe, expect, it } from 'vitest';

import type { CodeEditorHeldText, CodeEditorOverlayDocuments } from '../../../code-editor';
import type { FilePathRules } from '../../../file-session';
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
	| { readonly deleted: boolean; readonly kind: 'text'; readonly unsaved: boolean }
	| { readonly kind: 'error' | 'loading' };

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
		this.settle({ deleted: text.deleted, kind: 'text', unsaved: true });
	}

	public settle(state: FakeState): void {
		this.state = state;
		for (const listener of this.listeners) listener();
	}
}

const FILE = { kind: 'file', resource: { key: '/w/a', path: '/w/a' } } as const;
const CHANGE = {
	kind: 'change',
	left: { ...FILE, kind: 'git', ref: 'HEAD', repository: '/w' },
	right: FILE,
	title: 'a (Working Tree)',
} as const;

/** One overlay's content, whose documents the test attaches as the code editor loads. */
function createContents() {
	const documents = new Map<string, FakeDocument>();
	const left = new Map<string, unknown>();
	const viewStates = {
		current: (key: string) => left.get(key),
		follow: (key: string, other: string) => left.set(key, left.get(other)),
		set: (key: string, state: unknown) => left.set(key, state),
	};
	const open = (key: string) => {
		const document = new FakeDocument();
		documents.set(key, document);
		return { document, kind: 'text', release: () => undefined, viewStateKey: key, viewStates };
	};
	const store = new FileOverlayRegistry(false).store('w');
	const contents = new FileTabContents(store, () => {
		throw new Error('The fake documents hold no session.');
	});
	const attach = (): void =>
		contents.attach(
			() =>
				({
					dispose: () => undefined,
					open: ({ key }: { readonly key: string }) => open(key),
					openUntitled: open,
				}) as unknown as CodeEditorOverlayDocuments,
		);
	const row = () => store.state.getState().tabs.tabs.map(({ id, unsaved }) => ({ id, unsaved }));
	return { attach, contents, documents, left, row, store };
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

		contents.retarget([{ from: '/w/a', to: '/w/b' }], RULES);
		expect(row().at(1)).toEqual({ id: 'file:/w/b', unsaved: true });
		documents.get('/w/b')?.settle({ kind: 'error' });
		expect(documents.get('/w/b')?.restored).toEqual([before.edits]);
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

		contents.retarget([{ from: '/w/a', to: '/w/b' }], RULES);
		expect(contents.heldEdits('file:/w/b')).toMatchObject({
			text: before.edits,
			viewState: VIEW_STATE,
		});
		documents.get('/w/b')?.settle({ kind: 'error' });
		expect(documents.get('/w/b')?.restored).toEqual([before.edits]);
		expect(row()).toEqual([{ id: 'file:/w/b', unsaved: true }]);
	});
});
