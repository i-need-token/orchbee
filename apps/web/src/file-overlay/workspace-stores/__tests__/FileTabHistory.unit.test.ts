import { describe, expect, it } from 'vitest';

import type { FilePathRules } from '../../../file-session';
import type { FileTabInput } from '../../file-tab-inputs';
import { fileTabId } from '../../model';
import { FileOverlayRegistry } from '../FileOverlayRegistry';
import type { FileOverlayStore } from '../FileOverlayRegistry';

const RULES: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };

function file(path: string): FileTabInput {
	return { kind: 'file', resource: { key: path, path } };
}

const UNTITLED: FileTabInput = { kind: 'untitled', name: 'Untitled-1' };

function open(store: FileOverlayStore, input: FileTabInput): void {
	store.dispatch({ input, preview: false, type: 'file-opened' });
}

function moveTo(
	store: FileOverlayStore,
	input: FileTabInput,
	line: number,
	change: 'edit' | 'navigation' | 'other' = 'other',
): void {
	const place = { endColumn: 1, endLineNumber: line, startColumn: 1, startLineNumber: line };
	store.history.selected(fileTabId(input, undefined), place, change);
}

/** Goes back or forward as the Actions do, and says where to. */
function go(store: FileOverlayStore, direction: 'back' | 'forward'): string | null {
	const place = store.history.go(direction);
	if (place === null) return null;
	open(store, place.input);
	if (place.selection !== null) store.history.selected(place.id, place.selection, 'other');
	return `${fileTabId(place.input, undefined)}:${place.selection?.startLineNumber ?? '-'}`;
}

function emptyStore(): FileOverlayStore {
	return new FileOverlayRegistry(false).store('w1');
}

describe('FileTabHistory', () => {
	it('returns to each tab and to each place within one that the person moved far from', () => {
		const store = emptyStore();
		const a = file('/a');
		const b = file('/b');
		open(store, a);
		moveTo(store, a, 1);
		moveTo(store, a, 5);
		moveTo(store, a, 50);
		open(store, b);
		moveTo(store, b, 3);

		expect(go(store, 'back')).toBe(`${fileTabId(a, undefined)}:50`);
		expect(go(store, 'back')).toBe(`${fileTabId(a, undefined)}:5`);
		expect(store.history.canGo('back')).toBe(false);
		expect(go(store, 'forward')).toBe(`${fileTabId(a, undefined)}:50`);
		expect(go(store, 'forward')).toBe(`${fileTabId(b, undefined)}:3`);
		expect(store.history.canGo('forward')).toBe(false);
	});

	it('drops the places ahead once the person goes elsewhere', () => {
		const store = emptyStore();
		const a = file('/a');
		open(store, a);
		moveTo(store, a, 1);
		moveTo(store, a, 50);
		moveTo(store, a, 100);
		go(store, 'back');
		moveTo(store, a, 200);

		expect(store.history.canGo('forward')).toBe(false);
		expect(go(store, 'back')).toBe(`${fileTabId(a, undefined)}:50`);
	});

	it('keeps a near place that a command went to, and the tab of a closed file', () => {
		const store = emptyStore();
		const a = file('/a');
		open(store, a);
		moveTo(store, a, 1);
		moveTo(store, a, 4, 'navigation');
		store.dispatch({ target: { kind: 'active' }, type: 'close-requested' });

		expect(go(store, 'back')).toBe(`${fileTabId(a, undefined)}:1`);
		expect(store.state.getState().tabs.activeId).toBe(fileTabId(a, undefined));
	});

	it('forgets a closed tab that is no file, and a deleted file', () => {
		const store = emptyStore();
		const [a, b] = [file('/d/a'), file('/b')];
		open(store, a);
		open(store, UNTITLED);
		open(store, b);
		store.dispatch({ ids: [fileTabId(UNTITLED, undefined)], type: 'tabs-discarded' });
		expect(store.history.canGo('back')).toBe(true);

		store.history.deleted(['/d'], RULES, undefined);
		expect(store.history.canGo('back')).toBe(false);
	});

	it('follows a file that moves', () => {
		const store = emptyStore();
		const [a, b] = [file('/a'), file('/b')];
		open(store, a);
		moveTo(store, a, 1);
		open(store, b);
		store.history.moved([{ from: '/a', to: '/c' }], RULES, undefined);

		expect(go(store, 'back')).toBe(`${fileTabId(file('/c'), undefined)}:1`);
	});

	it('returns to the last edit wherever the person went since', () => {
		const store = emptyStore();
		const [a, b] = [file('/a'), file('/b')];
		open(store, a);
		expect(store.history.lastEdit()).toBeNull();
		moveTo(store, a, 7, 'edit');
		moveTo(store, a, 90);
		open(store, b);

		expect(store.history.lastEdit()).toMatchObject({ id: fileTabId(a, undefined) });
		expect(store.history.lastEdit()?.selection?.startLineNumber).toBe(7);
	});
});
