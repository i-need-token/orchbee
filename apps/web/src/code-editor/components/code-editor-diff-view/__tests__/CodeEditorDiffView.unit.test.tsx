// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { act, createElement, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CodeEditorTextDocument } from '../../../CodeEditorTextDocument';
import { CodeEditorViewStates } from '../../../CodeEditorViewStates';
import type { editor } from '../../../monaco-entry';
import { CodeEditorDiffView } from '../CodeEditorDiffView';

beforeAll(() => {
	Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
		configurable: true,
		value: true,
	});
});

afterAll(() => {
	Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
		configurable: true,
		value: false,
	});
});

class FakeModel {
	public getAlternativeVersionId(): number {
		return 1;
	}

	public getEOL(): string {
		return '\n';
	}

	public getValue(): string {
		return '';
	}

	public getVersionId(): number {
		return 1;
	}

	public onDidChangeContent(): { dispose(): void } {
		return { dispose: () => undefined };
	}

	/**
	 * The listeners in the order they were added, delivered as Monaco's emitters deliver them: from
	 * the list as it stood, skipping one removed meanwhile, except that removing the only one left
	 * forgets the list without clearing its place, so a delivery under way still calls it.
	 */
	private listeners: ((() => void) | null)[] = [];
	private size = 0;

	public dispose(): void {
		const delivered = this.listeners;
		for (const listener of delivered) listener?.();
	}

	public getLanguageId(): string {
		return 'plaintext';
	}

	public onDidChangeLanguage(): { dispose(): void } {
		return { dispose: () => undefined };
	}

	public onWillDispose(listener: () => void): { dispose(): void } {
		const entry = (): void => listener();
		this.listeners.push(entry);
		this.size += 1;
		let removed = false;
		return {
			dispose: () => {
				if (removed) return;
				removed = true;
				this.size -= 1;
				if (this.size === 0) {
					this.listeners = [];
					return;
				}
				this.listeners[this.listeners.indexOf(entry)] = null;
			},
		};
	}
}

interface FakePair {
	readonly modified: FakeModel;
	readonly original: FakeModel;
}

interface FakeViewModel {
	readonly dispose: () => void;
	readonly model: FakePair;
	readonly waitForDiff: () => Promise<void>;
}

/** One side's editor, of which only its listeners matter here. */
const SIDE_EDITOR = {
	onContextMenu: () => ({ dispose: () => undefined }),
	onDidChangeConfiguration: () => ({ dispose: () => undefined }),
	onDidChangeModel: () => ({ dispose: () => undefined }),
	onDidFocusEditorWidget: () => ({ dispose: () => undefined }),
};

/** Monaco's diff editor reduced to what a view state is, the line scrolled to, and its bug report. */
class FakeDiffEditor {
	/** How often a side was disposed of while the editor still compared it. */
	public bugs = 0;
	public disposed = false;
	public line = 1;
	public model: FakePair | null = null;
	private changes: [] | null = null;
	private tellComputed: () => void = () => undefined;
	private readonly computed = new Promise<void>((resolve) => {
		this.tellComputed = resolve;
	});
	private watches: { dispose(): void }[] = [];

	/** The diff is computed, and the space it takes moves another line into sight. */
	public computeDiff(line: number): void {
		this.changes = [];
		this.line = line;
		this.tellComputed();
	}

	public createViewModel(model: FakePair): FakeViewModel {
		return { dispose: () => undefined, model, waitForDiff: () => this.computed };
	}

	public dispose(): void {
		this.setModel(null);
		this.disposed = true;
	}

	public getContainerDomNode(): HTMLElement {
		return document.createElement('div');
	}

	public getLineChanges(): [] | null {
		return this.changes;
	}

	public getModel(): FakePair | null {
		return this.model;
	}

	public getModifiedEditor(): typeof SIDE_EDITOR {
		return SIDE_EDITOR;
	}

	public getOriginalEditor(): typeof SIDE_EDITOR {
		return SIDE_EDITOR;
	}

	public layout(): void {}

	public onDidChangeModel(): { dispose(): void } {
		return { dispose: () => undefined };
	}

	public onDidUpdateDiff(): { dispose(): void } {
		return { dispose: () => undefined };
	}

	public restoreViewState(state: { readonly line: number }): void {
		this.line = state.line;
	}

	public saveViewState(): { readonly line: number } | null {
		return this.model === null ? null : { line: this.line };
	}

	public setModel(viewModel: FakeViewModel | null): void {
		for (const watch of this.watches) watch.dispose();
		const pair = viewModel?.model ?? null;
		this.model = pair;
		this.line = 1;
		// Monaco reports a side disposed of before the editor's model was reset as a bug.
		this.watches =
			pair === null
				? []
				: [pair.original, pair.modified].map((side) =>
						side.onWillDispose(() => {
							this.bugs += 1;
						}),
					);
	}

	public updateOptions(): void {}
}

function textDocument(answers: boolean): CodeEditorTextDocument<FakeModel> {
	return new CodeEditorTextDocument<FakeModel>({
		createModel: () => new FakeModel(),
		limit: 10,
		updateModel: () => undefined,
		read: () =>
			answers
				? Promise.resolve({
						kind: 'ok',
						value: {
							bom: false,
							changed: false,
							encoding: 'utf8',
							kind: 'text',
							lineEnding: 'lf',
							text: '',
							version: { mtimeMs: 0, sha256: null, size: 0 },
						},
					})
				: new Promise(() => undefined),
	});
}

function shownModel(document: CodeEditorTextDocument<FakeModel>): FakeModel {
	const state = document.getState();
	if (state.kind !== 'text') throw new Error(`Expected text, got ${state.kind}.`);
	return state.model;
}

/** A view over fake editors, and the diffs it shows. */
function createDiffView() {
	const editors: FakeDiffEditor[] = [];
	const runtime = {
		editor: {
			createDiffEditor: () => {
				const created = new FakeDiffEditor();
				editors.push(created);
				return created;
			},
			MouseTargetType: {},
		},
		languages: { getLanguages: () => [] },
	} as unknown as ComponentProps<typeof CodeEditorDiffView>['runtime'];
	const viewStates = new CodeEditorViewStates<editor.IDiffEditorViewState>();
	const container = document.createElement('div');
	const root = createRoot(container);
	const show = async (
		original: CodeEditorTextDocument<FakeModel>,
		modified: CodeEditorTextDocument<FakeModel>,
		key: string,
	): Promise<void> => {
		await act(async () => {
			root.render(
				createElement(
					OrchbeeI18nProvider,
					{ locale: 'en-US' },
					createElement(CodeEditorDiffView, {
						modified: modified as unknown as CodeEditorTextDocument<editor.ITextModel>,
						name: key,
						onShowWhitespace: () => undefined,
						options: {
							hideUnchangedRegions: false,
							ignoreTrimWhitespace: true,
							renderSideBySide: true,
							showMoves: false,
							useInlineViewWhenSpaceIsLimited: true,
						},
						original: original as unknown as CodeEditorTextDocument<editor.ITextModel>,
						runtime,
						viewStateKey: key,
						viewStates,
					}),
				),
			);
		});
	};
	return { container, editors, root, show, viewStates };
}

describe('CodeEditorDiffView', () => {
	it('moves one diff editor between pairs and lets go of a pair before either side goes', async () => {
		const { editors, root, show, viewStates } = createDiffView();
		const head = textDocument(true);
		const working = textDocument(true);
		const staged = textDocument(true);
		const index = textDocument(true);
		const loading = textDocument(false);
		await Promise.resolve();

		await show(head, working, 'working');
		const [only] = editors;
		if (only === undefined) throw new Error('The view created no diff editor.');
		only.line = 30;

		await show(staged, index, 'index');
		expect(only.model).toEqual({ modified: shownModel(index), original: shownModel(staged) });
		expect(only.line).toBe(1);
		only.line = 5;

		await show(head, working, 'working');
		expect(only.line).toBe(30);
		only.line = 12;

		// Behind a placeholder the editor still holds its pair, so the owner's disposal must not
		// reach it while it does.
		await show(head, loading, 'loading');
		expect(viewStates.get('working')).toEqual({ line: 12 });
		working.dispose();
		expect(only.model).toBeNull();
		head.dispose();

		await act(async () => root.unmount());
		expect(editors).toHaveLength(1);
		expect(only.disposed).toBe(true);
		expect(only.bugs).toBe(0);
		expect(viewStates.get('index')).toEqual({ line: 5 });
		expect(viewStates.get('working')).toEqual({ line: 12 });
	});

	it.each([
		{ input: 'nothing', shown: 40 },
		{ input: 'keydown', shown: 7 },
		{ input: 'wheel', shown: 7 },
	])(
		'shows a computed diff where it was left, after $input meanwhile',
		async ({ input, shown }) => {
			const { container, editors, root, show, viewStates } = createDiffView();
			const left = { line: 40 } as unknown as editor.IDiffEditorViewState;
			viewStates.set('working', left);
			const head = textDocument(true);
			const working = textDocument(true);
			await Promise.resolve();

			await show(head, working, 'working');
			const [only] = editors;
			const host = container.querySelector('[data-slot="code-editor-diff-view"] > div');
			if (only === undefined || host === null) throw new Error('The view created no diff editor.');
			expect(only.line).toBe(40);
			if (input !== 'nothing') host.dispatchEvent(new Event(input));
			await act(async () => only.computeDiff(7));
			expect(only.line).toBe(shown);

			await act(async () => root.unmount());
		},
	);
});
