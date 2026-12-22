import { describe, expect, it } from 'vitest';

import type { CodeEditorOverlayDocuments } from '../../../code-editor';
import { FileOverlayRegistry } from '../FileOverlayRegistry';
import { FileTabContents } from '../FileTabContents';

const WORKSPACE = '0123456789abcdef0123456789abcdef';

function file(path: string) {
	return { kind: 'file', resource: { key: path, path } } as const;
}

const CHANGE = {
	kind: 'change',
	left: { ...file('/w/a'), kind: 'git', ref: 'HEAD', repository: '/w' },
	right: file('/w/a'),
	title: 'a (Working Tree)',
} as const;

/** A text left with lines selected and its first line scrolled past, as Monaco has it. */
function textState(lineNumber: number) {
	return {
		contributionsState: { folding: { collapsed: ['a line of the file'] } },
		cursorState: [
			{
				inSelectionMode: true,
				position: { column: 4, lineNumber },
				selectionStart: { column: 1, lineNumber: lineNumber - 1 },
			},
		],
		viewState: {
			firstPosition: { column: 1, lineNumber: lineNumber - 2 },
			firstPositionDeltaTop: -6.4,
			scrollLeft: 12,
		},
	};
}

function viewStates() {
	const states = new Map<string, unknown>();
	return {
		current: (key: string) => states.get(key),
		set: (key: string, state: unknown) => states.set(key, state),
	};
}

/** A run of the window over the device's storage, whose editors the test leaves where it likes. */
function startRun(stored: Map<string, string>) {
	const registry = new FileOverlayRegistry({
		getItem: (key) => stored.get(key) ?? null,
		scopeOf: () => ({ machine: 'local', session: 'default' }),
		setItem: (key, value) => stored.set(key, value),
	});
	registry.retain(new Set([WORKSPACE]));
	const store = registry.store(WORKSPACE);
	const views = {
		diffViewStates: viewStates(),
		imageViewStates: viewStates(),
		multiDiffViewStates: viewStates(),
		textViewStates: viewStates(),
	};
	const contents = new FileTabContents(
		store,
		{
			has: () => true,
			hold: () => {
				throw new Error('The fake documents hold no session.');
			},
			subscribe: () => () => undefined,
		},
		() => {
			throw new Error('No tab is a search editor.');
		},
	);
	const hold = { document: {}, kind: 'image', release: () => undefined, viewStateKey: '' };
	contents.attach(
		() =>
			({
				...views,
				dispose: () => undefined,
				open: () => hold,
			}) as unknown as CodeEditorOverlayDocuments,
	);
	return { contents, registry, store, views };
}

describe('the positions of file tabs', () => {
	it('show the tabs of the next run where they were left, and hold none of their text', () => {
		const stored = new Map<string, string>();
		const before = startRun(stored);
		for (const input of [file('/w/a'), file('/w/b'), file('/w/c.png'), CHANGE]) {
			before.store.dispatch({ input, preview: false, type: 'file-opened' });
		}
		const { diffViewStates, imageViewStates, textViewStates } = before.views;
		textViewStates.set('/w/a', textState(30));
		textViewStates.set('/w/b', textState(40));
		imageViewStates.set('/w/c.png', { scale: 2, scrollLeft: 5.2, scrollTop: 7 });
		const changeId = before.store.state.getState().tabs.activeId ?? '';
		diffViewStates.set(changeId, { modified: textState(50), original: textState(3) });
		before.contents.keepPositions();

		const after = startRun(stored);
		const kept = textState(30);
		expect(after.views.textViewStates.current('/w/a')).toMatchObject({
			contributionsState: {},
			cursorState: kept.cursorState,
			viewState: { firstPosition: kept.viewState.firstPosition, scrollLeft: 12 },
		});
		expect(after.views.imageViewStates.current('/w/c.png')).toMatchObject({ scale: 2 });
		expect(after.views.diffViewStates.current(changeId)).toMatchObject({
			modified: { cursorState: textState(50).cursorState },
		});
		expect([...stored.values()].join('')).not.toContain('a line of the file');

		after.store.dispatch({ ids: ['file:/w/b'], type: 'tabs-discarded' });
		after.contents.keepPositions();
		const later = startRun(stored);
		later.store.dispatch({ input: file('/w/b'), preview: false, type: 'file-opened' });
		expect(later.views.textViewStates.current('/w/b')).toBeUndefined();
		expect(later.views.textViewStates.current('/w/a')).toBeDefined();

		const size = stored.size;
		later.registry.retain(new Set());
		expect(stored.size).toBe(size);
		expect([...stored.values()].join('')).not.toContain(WORKSPACE);
	});
});
