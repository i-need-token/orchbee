import { describe, expect, it, vi } from 'vitest';

import { loadWorkbenchFileBarHost } from '../../../workbench';
import {
	KeyboardShortcutSettingsController,
	keyboardShortcutBindingSource,
} from '../keyboard-shortcut-settings-controller';
import { loadKeyboardShortcutScopedRules } from '../loadKeyboardShortcutScopedRules';

const CURRENT_STORAGE_KEY = 'orchbee:web:keyboard-shortcut-overrides:v1';
/** The File Bar family's rows and rules, which its host brings. */
const { scopedShortcuts } = await loadWorkbenchFileBarHost();
const scopedRules = await loadKeyboardShortcutScopedRules();

describe('KeyboardShortcutSettingsController', () => {
	it('publishes one immutable effective snapshot and persists a custom binding', () => {
		const setItem = vi.fn<(key: string, value: string) => void>();
		const controller = new KeyboardShortcutSettingsController({
			platform: 'standard',
			storage: { getItem: () => null, setItem },
		});
		const listener = vi.fn<() => void>();
		controller.subscribe(listener);

		expect(
			controller.setShortcut('workbench.search.all.open', {
				code: 'KeyY',
				modifiers: ['mod', 'shift'],
			}),
		).toEqual({ kind: 'applied-and-saved' });
		expect(controller.current()['workbench.search.all.open']).toEqual({
			code: 'KeyY',
			modifiers: ['mod', 'shift'],
		});
		expect(
			keyboardShortcutBindingSource(controller.getSnapshot(), 'workbench.search.all.open'),
		).toBe('custom');
		expect(listener).toHaveBeenCalledOnce();
		expect(setItem).toHaveBeenCalledOnce();
		expect(setItem.mock.calls[0]?.[0]).toBe(CURRENT_STORAGE_KEY);
	});

	it('refuses keys another shortcut the person set holds, without changing, writing, or publishing', () => {
		const setItem = vi.fn<(key: string, value: string) => void>();
		const controller = new KeyboardShortcutSettingsController({
			platform: 'standard',
			storage: { getItem: () => null, setItem },
		});
		const keys = { code: 'KeyY', modifiers: ['mod', 'shift'] } as const;
		controller.setShortcut('terminal.search.open', keys);
		setItem.mockClear();
		const before = controller.getSnapshot();
		const listener = vi.fn<() => void>();
		controller.subscribe(listener);

		expect(controller.setShortcut('workbench.search.all.open', keys)).toMatchObject({
			conflict: {
				conflictingShortcutId: 'terminal.search.open',
				shortcutId: 'workbench.search.all.open',
			},
			kind: 'conflict',
		});
		expect(controller.getSnapshot()).toBe(before);
		expect(setItem).not.toHaveBeenCalled();
		expect(listener).not.toHaveBeenCalled();
	});

	it("gives a default's keys to the shortcut the person sets on them until it leaves them", () => {
		const controller = new KeyboardShortcutSettingsController({
			platform: 'standard',
			storage: { getItem: () => null, setItem: () => undefined },
		});
		// Find in terminal's default keys.
		const findKeys = { code: 'KeyF', modifiers: ['mod', 'shift'] } as const;

		expect(controller.setShortcut('workbench.search.all.open', findKeys)).toEqual({
			kind: 'applied-and-saved',
		});
		expect(controller.current()['workbench.search.all.open']).toEqual(findKeys);
		expect(controller.current()['terminal.search.open']).toBeNull();
		// Recording its own default back counts as the person's keys, which another already holds.
		expect(controller.setShortcut('terminal.search.open', findKeys)).toMatchObject({
			conflict: { conflictingShortcutId: 'workbench.search.all.open' },
			kind: 'conflict',
		});
		expect(controller.resetShortcut('workbench.search.all.open')).toEqual({
			kind: 'applied-and-saved',
		});
		expect(controller.current()['terminal.search.open']).toEqual(findKeys);
		controller.dispose();
	});

	it('keeps keys an older release set on a File Bar default and applies later changes', () => {
		// Toggle File Bar's default keys, which a release without the File Bar left free.
		const keys = { code: 'KeyB', modifiers: ['mod', 'alt'] } as const;
		const record = JSON.stringify({
			overrides: [{ chord: keys, shortcutId: 'workbench.search.all.open' }],
			version: 1,
		});
		const controller = new KeyboardShortcutSettingsController({
			platform: 'standard',
			scopedShortcuts: { entries: scopedShortcuts, rules: scopedRules },
			storage: {
				getItem: (key) => (key === CURRENT_STORAGE_KEY ? record : null),
				setItem: () => undefined,
			},
		});
		const offersFileBarToggle = (): boolean =>
			controller
				.getSnapshot()
				.scopedBindings.some(
					({ definition }) => definition.shortcutId === 'workbench.file-bar.toggle',
				);

		expect(controller.getSnapshot().persistenceIssue).toBeNull();
		expect(controller.current()['workbench.search.all.open']).toEqual(keys);
		expect(offersFileBarToggle()).toBe(false);
		expect(
			controller.setShortcut('terminal.search.open', { code: 'KeyY', modifiers: ['mod', 'shift'] }),
		).toEqual({ kind: 'applied-and-saved' });
		expect(
			controller.setScopedShortcut('workbench.file-bar.toggle', [
				{ code: 'KeyJ', modifiers: ['mod', 'alt'] },
			]),
		).toEqual({ kind: 'applied-and-saved' });
		expect(offersFileBarToggle()).toBe(true);
		controller.dispose();
	});

	it('restores one custom item to its platform default and removes the override', () => {
		const records: string[] = [];
		const controller = new KeyboardShortcutSettingsController({
			platform: 'apple',
			storage: {
				getItem: () => null,
				setItem: (_key, value) => records.push(value),
			},
		});
		controller.setShortcut('terminal.search.open', {
			code: 'KeyG',
			modifiers: ['mod'],
		});

		expect(controller.resetShortcut('terminal.search.open')).toEqual({
			kind: 'applied-and-saved',
		});
		expect(controller.current()['terminal.search.open']).toEqual({
			code: 'KeyF',
			modifiers: ['mod'],
		});
		expect(controller.getSnapshot().overrides).toEqual([]);
		expect(records.at(-1)).toBe('{"overrides":[],"version":1}');
		expect(controller.resetShortcut('terminal.search.open')).toEqual({ kind: 'unchanged' });
	});

	it('keeps a failed write active for the session and retries on the next legal update', () => {
		let writes = 0;
		const controller = new KeyboardShortcutSettingsController({
			platform: 'standard',
			storage: {
				getItem: () => null,
				setItem: () => {
					writes += 1;
					if (writes === 1) throw new Error('quota');
				},
			},
		});
		const chord = { code: 'KeyY', modifiers: ['mod', 'shift'] as const };

		expect(controller.setShortcut('workbench.search.all.open', chord)).toEqual({
			kind: 'applied-session-only',
		});
		expect(controller.getSnapshot().persistenceIssue).toBe('write-failed');
		expect(controller.setShortcut('workbench.search.all.open', chord)).toEqual({
			kind: 'applied-and-saved',
		});
		expect(controller.getSnapshot().persistenceIssue).toBeNull();
		expect(writes).toBe(2);
	});

	it('commits before storage and drains a reentrant edit without losing either binding', () => {
		let controller: KeyboardShortcutSettingsController | undefined;
		let stored = '';
		let depth = 0;
		let maximumDepth = 0;
		let observedCode: string | undefined;
		let nestedResult: unknown;
		let writes = 0;
		controller = new KeyboardShortcutSettingsController({
			platform: 'standard',
			storage: {
				getItem: () => null,
				setItem: (_key, value) => {
					depth += 1;
					maximumDepth = Math.max(maximumDepth, depth);
					writes += 1;
					if (writes === 1) {
						observedCode = controller?.current()['workbench.search.all.open']?.code;
						nestedResult = controller?.setShortcut('terminal.search.open', {
							code: 'KeyU',
							modifiers: ['mod', 'alt', 'shift'],
						});
					}
					stored = value;
					depth -= 1;
				},
			},
		});

		expect(
			controller.setShortcut('workbench.search.all.open', {
				code: 'KeyY',
				modifiers: ['mod', 'shift'],
			}),
		).toEqual({ kind: 'applied-and-saved' });
		expect(observedCode).toBe('KeyY');
		expect(nestedResult).toEqual({ kind: 'applied-session-only' });
		expect(maximumDepth).toBe(1);
		expect(writes).toBe(2);
		expect(controller.current()['terminal.search.open']?.code).toBe('KeyU');
		expect(controller.current()['workbench.search.all.open']?.code).toBe('KeyY');
		expect(JSON.parse(stored)).toEqual({
			overrides: [
				{
					chord: { code: 'KeyU', modifiers: ['mod', 'alt', 'shift'] },
					shortcutId: 'terminal.search.open',
				},
				{
					chord: { code: 'KeyY', modifiers: ['mod', 'shift'] },
					shortcutId: 'workbench.search.all.open',
				},
			],
			version: 1,
		});
	});

	it('keeps a newer write failure visible after the older storage call succeeds', () => {
		let controller: KeyboardShortcutSettingsController | undefined;
		let writes = 0;
		controller = new KeyboardShortcutSettingsController({
			platform: 'standard',
			storage: {
				getItem: () => null,
				setItem: () => {
					writes += 1;
					if (writes > 1) throw new Error('Latest preference write failed.');
					controller?.resetShortcut('workbench.search.all.open');
				},
			},
		});

		expect(
			controller.setShortcut('workbench.search.all.open', {
				code: 'KeyY',
				modifiers: ['mod', 'shift'],
			}),
		).toEqual({ kind: 'applied-session-only' });
		expect(writes).toBe(2);
		expect(controller.getSnapshot()).toMatchObject({
			overrides: [],
			persistenceIssue: 'write-failed',
		});
	});

	it('does not publish a storage completion after disposal', () => {
		let controller: KeyboardShortcutSettingsController | undefined;
		let retiredSnapshot: unknown;
		controller = new KeyboardShortcutSettingsController({
			platform: 'standard',
			storage: {
				getItem: () => null,
				setItem: () => {
					controller?.dispose();
					retiredSnapshot = controller?.getSnapshot();
					throw new Error('Storage failed after retirement.');
				},
			},
		});
		const listener = vi.fn<() => void>();
		controller.subscribe(listener);

		expect(
			controller.setShortcut('workbench.search.all.open', {
				code: 'KeyY',
				modifiers: ['mod', 'shift'],
			}),
		).toEqual({ kind: 'disposed' });
		expect(controller.getSnapshot()).toBe(retiredSnapshot);
		expect(controller.current()['workbench.search.all.open']?.code).toBe('KeyY');
		expect(listener).not.toHaveBeenCalled();
	});

	it('falls back after an invalid stored record and stops writes and notifications after disposal', () => {
		const setItem = vi.fn<(key: string, value: string) => void>();
		const controller = new KeyboardShortcutSettingsController({
			platform: 'apple',
			storage: { getItem: () => '{', setItem },
		});
		expect(controller.getSnapshot().persistenceIssue).toBe('invalid-record');
		// The fallback is the platform's default, which a controller over empty storage holds.
		const defaults = new KeyboardShortcutSettingsController({
			platform: 'apple',
			storage: { getItem: () => null, setItem: () => undefined },
		});
		expect(controller.current()['workbench.search.all.open']).toEqual(
			defaults.current()['workbench.search.all.open'],
		);
		defaults.dispose();
		const listener = vi.fn<() => void>();
		controller.subscribe(listener);
		controller.dispose();

		expect(
			controller.setShortcut('workbench.search.all.open', {
				code: 'KeyG',
				modifiers: ['mod'],
			}),
		).toEqual({ kind: 'disposed' });
		expect(setItem).not.toHaveBeenCalled();
		expect(listener).not.toHaveBeenCalled();
	});
});
