import { describe, expect, it } from 'vitest';

import type { FileRecordStorage } from '../../file-session';
import { DEFAULT_FILE_BAR_LAYOUT } from '../file-bar-layout';
import { readFileBarLayout, writeFileBarLayout } from '../file-bar-layout-storage';
import { FileBarWorkspaceVisibility } from '../FileBarWorkspaceVisibility';

const LAYOUT_KEY = 'orchbee:file-bar:layout:v1';
const VISIBILITY_KEY = 'orchbee:file-bar:workspace-visibility:v1';

function workspaceId(index: number): string {
	return index.toString(16).padStart(32, '0');
}

const A = workspaceId(1);
const B = workspaceId(2);
const C = workspaceId(3);

/** One device's storage, which the windows of every Session share. */
function deviceStorage(values = new Map<string, string>()) {
	return {
		/** What a window of the Session reaches it through. */
		of: (session = 'default'): FileRecordStorage => ({
			getItem: (key) => values.get(key) ?? null,
			scopeOf: () => ({ machine: 'local', session }),
			setItem: (key, value) => {
				values.set(key, value);
			},
		}),
		values,
	};
}

/**
 * A window's run, which keeps the layout as the Workbench does: how the File Bar is last left, from
 * what each show or hide returns.
 */
function startRun(storage: FileRecordStorage) {
	const visibility = new FileBarWorkspaceVisibility(storage);
	const lastLeft = (): boolean => readFileBarLayout(storage).visible;
	return {
		forget: (workspaceIds: readonly string[]) => visibility.forget(workspaceIds),
		/** The person shows or hides the File Bar in the Workspace the window shows. */
		set: (shown: string | null, visible: boolean) => {
			const left = visibility.set(shown, visible, lastLeft());
			writeFileBarLayout(storage, { ...readFileBarLayout(storage), visible: left });
		},
		/** The window shows a Workspace, and whether the File Bar shows docked in it. */
		show: (shown: string): boolean => {
			visibility.shown(shown);
			return visibility.visibleIn(shown, lastLeft());
		},
	};
}

describe('the File Bar shown or hidden in each Workspace', () => {
	it('starts every Workspace as a layout from before kept it, and keeps each one as it changes', () => {
		const device = deviceStorage(
			new Map([[LAYOUT_KEY, JSON.stringify({ ...DEFAULT_FILE_BAR_LAYOUT, visible: true })]]),
		);
		const run = startRun(device.of());
		expect([run.show(A), run.show(B)]).toEqual([true, true]);

		run.set(B, false);

		// A keeps what it showed, B what the person chose, and C, not shown yet, starts as last left.
		expect([run.show(A), run.show(B), run.show(C)]).toEqual([true, false, false]);
		run.set(C, true);
		expect([run.show(A), run.show(B), run.show(C)]).toEqual([true, false, true]);

		const next = startRun(device.of());
		expect([next.show(A), next.show(B), next.show(C)]).toEqual([true, false, true]);
		// A Workspace new to this device starts as the File Bar was last left.
		expect(next.show(workspaceId(4))).toBe(true);
	});

	it('starts hidden on a device that kept nothing, and keeps a Workspace never shown as last left', () => {
		const device = deviceStorage();
		const run = startRun(device.of());
		expect(run.show(A)).toBe(false);

		run.set(A, true);
		run.set(A, false);
		run.set(A, true);

		expect(run.show(B)).toBe(true);
		expect(device.values.has(VISIBILITY_KEY)).toBe(true);
		const kept = JSON.parse(device.values.get(VISIBILITY_KEY) ?? 'null');
		expect(kept).toEqual({
			workspaces: [{ session: 'default', visible: true, workspaceId: A }],
		});
	});

	it('keeps the Workspaces of each Session apart, as their IDs are unique only within it', () => {
		const device = deviceStorage();
		const one = startRun(device.of('one'));
		one.show(A);
		one.set(A, true);

		const two = startRun(device.of('two'));
		expect(two.show(A)).toBe(true);
		two.set(A, false);

		expect(startRun(device.of('one')).show(A)).toBe(true);
		expect(startRun(device.of('two')).show(A)).toBe(false);

		startRun(device.of('two')).forget([A]);
		expect(startRun(device.of('one')).show(A)).toBe(true);
	});

	it('forgets a Workspace that is gone, which a later one with its ID would not inherit', () => {
		const device = deviceStorage();
		const run = startRun(device.of());
		run.set(A, true);
		run.set(B, false);

		run.forget([B]);

		expect(JSON.parse(device.values.get(VISIBILITY_KEY) ?? 'null')).toEqual({
			workspaces: [{ session: 'default', visible: true, workspaceId: A }],
		});
	});

	it('keeps the most recently changed Workspaces within its bound', () => {
		const device = deviceStorage();
		const run = startRun(device.of());
		const ids = Array.from({ length: 201 }, (_, index) => workspaceId(index + 10));
		for (const id of ids) {
			run.set(id, true);
			run.set(id, false);
		}
		run.set(null, true);

		const kept: { readonly workspaces: readonly unknown[] } = JSON.parse(
			device.values.get(VISIBILITY_KEY) ?? 'null',
		);
		expect(kept.workspaces).toHaveLength(200);
		const next = startRun(device.of());
		// The least recently changed one fell out, so it shows the File Bar as it was last left.
		expect(next.show(ids[0] ?? '')).toBe(true);
		expect(next.show(ids[200] ?? '')).toBe(false);
	});

	it.each([
		'not-json',
		'null',
		'{"workspaces":[{"session":"default","visible":"yes","workspaceId":"00000000000000000000000000000001"}]}',
		'{"workspaces":[{"session":"default","visible":false,"workspaceId":"workspace-1"}]}',
		'{"workspaces":[{"session":"default","visible":false,"workspaceId":"00000000000000000000000000000001","extra":1}]}',
	])('shows the File Bar as it was last left from the record %s', (record) => {
		const device = deviceStorage(
			new Map([
				[LAYOUT_KEY, JSON.stringify({ ...DEFAULT_FILE_BAR_LAYOUT, visible: true })],
				[VISIBILITY_KEY, record],
			]),
		);
		expect(startRun(device.of()).show(A)).toBe(true);
	});
});
