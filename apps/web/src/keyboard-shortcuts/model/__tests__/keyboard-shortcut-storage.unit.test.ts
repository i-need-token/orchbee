import { describe, expect, it, vi } from 'vitest';

import { loadWorkbenchFileBarHost } from '../../../workbench';
import { keyboardShortcutScopedDeclarations } from '../keyboard-shortcut-scoped-catalog';
import {
	readKeyboardShortcutSteps,
	writeKeyboardShortcutSteps,
} from '../keyboard-shortcut-steps-storage';
import {
	readKeyboardShortcutOverrides,
	writeKeyboardShortcutOverrides,
} from '../keyboard-shortcut-storage';

const STORAGE_KEY = 'orchbee:web:keyboard-shortcut-overrides:v1';
const STEPS_STORAGE_KEY = 'orchbee:web:keyboard-shortcut-overrides:v2';
const V1_RECORD = JSON.stringify({
	overrides: [
		{
			chord: { code: 'KeyY', modifiers: ['mod', 'shift'] },
			shortcutId: 'workbench.search.all.open',
		},
	],
	version: 1,
});
const WINDOW_OVERRIDE = {
	chord: { code: 'KeyY', modifiers: ['mod', 'shift'] },
	shortcutId: 'workbench.search.all.open',
} as const;
/** The File Bar family's shortcuts as a standard window with the File Bar's host lists them. */
const SCOPED_DECLARATIONS = keyboardShortcutScopedDeclarations(
	(await loadWorkbenchFileBarHost()).scopedShortcuts,
	'standard',
);
const FILE_BAR_SEQUENCE = [
	{ code: 'KeyK', modifiers: ['mod'] },
	{ code: 'KeyB', modifiers: [] },
] as const;

describe('keyboard shortcut storage', () => {
	it('restores one strict, sorted, canonical v1 override record', () => {
		const storage = storageWith({
			[STORAGE_KEY]: JSON.stringify({
				overrides: [
					{
						chord: { code: 'KeyY', modifiers: ['mod', 'shift'] },
						shortcutId: 'workbench.search.all.open',
					},
				],
				version: 1,
			}),
		});

		expect(readKeyboardShortcutOverrides(storage, 'standard')).toEqual({
			issue: null,
			overrides: [
				{
					chord: { code: 'KeyY', modifiers: ['mod', 'shift'] },
					shortcutId: 'workbench.search.all.open',
				},
			],
		});
	});

	it.each([
		['malformed JSON', '{'],
		['unsupported version', JSON.stringify({ overrides: [], version: 2 })],
		['unknown record field', JSON.stringify({ overrides: [], unexpected: true, version: 1 })],
		[
			'unknown shortcut ID',
			JSON.stringify({
				overrides: [{ chord: { code: 'KeyG', modifiers: ['mod'] }, shortcutId: 'unknown' }],
				version: 1,
			}),
		],
		[
			'duplicate shortcut ID',
			JSON.stringify({
				overrides: [
					{
						chord: { code: 'KeyG', modifiers: ['mod'] },
						shortcutId: 'workbench.search.all.open',
					},
					{
						chord: { code: 'KeyH', modifiers: ['mod'] },
						shortcutId: 'workbench.search.all.open',
					},
				],
				version: 1,
			}),
		],
		[
			'unsorted overrides',
			JSON.stringify({
				overrides: [
					{
						chord: { code: 'KeyG', modifiers: ['mod'] },
						shortcutId: 'workbench.settings.open',
					},
					{
						chord: { code: 'KeyH', modifiers: ['mod'] },
						shortcutId: 'terminal.search.open',
					},
				],
				version: 1,
			}),
		],
		[
			'noncanonical modifier alias',
			JSON.stringify({
				overrides: [
					{
						chord: { code: 'KeyG', modifiers: ['control'] },
						shortcutId: 'workbench.search.all.open',
					},
				],
				version: 1,
			}),
		],
		[
			'two overrides on one chord',
			JSON.stringify({
				overrides: [
					{
						chord: { code: 'KeyY', modifiers: ['mod', 'shift'] },
						shortcutId: 'terminal.search.open',
					},
					{
						chord: { code: 'KeyY', modifiers: ['mod', 'shift'] },
						shortcutId: 'workbench.search.all.open',
					},
				],
				version: 1,
			}),
		],
	] as const)('rejects the whole v1 record for %s', (_case, serialized) => {
		expect(
			readKeyboardShortcutOverrides(storageWith({ [STORAGE_KEY]: serialized }), 'standard'),
		).toEqual({ issue: 'invalid-record', overrides: [] });
	});

	it("keeps an override on a default's keys and one whose keys became its own default", () => {
		// Find in terminal has Ctrl+Shift+F by default, and Clear terminal Ctrl+Shift+L.
		const takesDefault = {
			chord: { code: 'KeyF', modifiers: ['mod', 'shift'] },
			shortcutId: 'workbench.search.all.open',
		} as const;
		const serialized = JSON.stringify({
			overrides: [
				{ chord: { code: 'KeyL', modifiers: ['mod', 'shift'] }, shortcutId: 'terminal.clear' },
				takesDefault,
			],
			version: 1,
		});
		expect(
			readKeyboardShortcutOverrides(storageWith({ [STORAGE_KEY]: serialized }), 'standard'),
		).toEqual({ issue: null, overrides: [takesDefault] });
	});

	it('never consults older records when an invalid v1 record exists', () => {
		const getItem = vi.fn<(key: string) => string | null>((key) =>
			key === STORAGE_KEY ? '{' : JSON.stringify({ overrides: [], version: 2 }),
		);

		expect(readKeyboardShortcutOverrides({ getItem, setItem: () => undefined }, 'apple')).toEqual({
			issue: 'invalid-record',
			overrides: [],
		});
		expect(getItem).toHaveBeenCalledTimes(1);
		expect(getItem).toHaveBeenCalledWith(STORAGE_KEY);
	});

	it('reports read failures and writes one stable complete v1 record', () => {
		expect(
			readKeyboardShortcutOverrides(
				{
					getItem: () => {
						throw new Error('unavailable');
					},
					setItem: () => undefined,
				},
				'apple',
			),
		).toEqual({ issue: 'read-failed', overrides: [] });

		const setItem = vi.fn<(key: string, value: string) => void>();
		expect(
			writeKeyboardShortcutOverrides({ getItem: () => null, setItem }, [
				{
					chord: { code: 'KeyY', modifiers: ['mod', 'shift'] },
					shortcutId: 'workbench.search.all.open',
				},
			]),
		).toBe(true);
		expect(setItem).toHaveBeenCalledWith(
			STORAGE_KEY,
			'{"overrides":[{"chord":{"code":"KeyY","modifiers":["mod","shift"]},"shortcutId":"workbench.search.all.open"}],"version":1}',
		);
	});
});

describe('keyboard shortcut steps storage', () => {
	it('keeps a release on v1 and reads v1 as one-step bindings until a v2 record exists', () => {
		const v2Record = JSON.stringify({
			overrides: [
				{ shortcutId: 'workbench.file-bar.toggle.in-file-bar', steps: FILE_BAR_SEQUENCE },
			],
			version: 2,
		});
		const getItem = vi.fn<(key: string) => string | null>((key) =>
			key === STORAGE_KEY ? V1_RECORD : v2Record,
		);
		expect(
			readKeyboardShortcutOverrides({ getItem, setItem: () => undefined }, 'standard'),
		).toEqual({ issue: null, overrides: [WINDOW_OVERRIDE] });
		expect(getItem.mock.calls).toEqual([[STORAGE_KEY]]);

		const setItem = vi.fn<(key: string, value: string) => void>();
		expect(
			readKeyboardShortcutSteps(
				{ getItem: (key) => (key === STORAGE_KEY ? V1_RECORD : null), setItem },
				SCOPED_DECLARATIONS,
				'standard',
			),
		).toEqual({ issue: null, overrides: [WINDOW_OVERRIDE], scopedOverrides: [] });
		expect(setItem).not.toHaveBeenCalled();
	});

	it('keeps the window overrides that a window reading only v1 set after the v2 record', () => {
		const scopedOverride = {
			sequence: FILE_BAR_SEQUENCE,
			shortcutId: 'workbench.file-bar.toggle.in-file-bar',
		} as const;
		const v2Record = JSON.stringify({
			overrides: [{ shortcutId: scopedOverride.shortcutId, steps: FILE_BAR_SEQUENCE }],
			version: 2,
		});
		expect(
			readKeyboardShortcutSteps(
				storageWith({ [STEPS_STORAGE_KEY]: v2Record, [STORAGE_KEY]: V1_RECORD }),
				SCOPED_DECLARATIONS,
				'standard',
			),
		).toEqual({ issue: null, overrides: [WINDOW_OVERRIDE], scopedOverrides: [scopedOverride] });

		// The window's keys an older release set win over the File Bar's that a newer one stored.
		const keys = { code: 'KeyJ', modifiers: ['mod', 'alt'] } as const;
		const conflicting = JSON.stringify({
			overrides: [{ shortcutId: 'workbench.file-bar.toggle', steps: [keys] }],
			version: 2,
		});
		const v1Record = JSON.stringify({
			overrides: [{ chord: keys, shortcutId: 'workbench.search.all.open' }],
			version: 1,
		});
		expect(
			readKeyboardShortcutSteps(
				storageWith({ [STEPS_STORAGE_KEY]: conflicting, [STORAGE_KEY]: v1Record }),
				SCOPED_DECLARATIONS,
				'standard',
			),
		).toEqual({
			issue: null,
			overrides: [{ chord: keys, shortcutId: 'workbench.search.all.open' }],
			scopedOverrides: [],
		});
	});

	it('writes the window overrides as v1, then every override as steps', () => {
		const setItem = vi.fn<(key: string, value: string) => void>();
		const scopedOverrides = [
			{ sequence: FILE_BAR_SEQUENCE, shortcutId: 'workbench.file-bar.toggle.in-file-bar' },
		] as const;
		expect(
			writeKeyboardShortcutSteps(
				{ getItem: () => null, setItem },
				[WINDOW_OVERRIDE],
				scopedOverrides,
			),
		).toBe(true);
		expect(setItem.mock.calls.map(([key]) => key)).toEqual([STORAGE_KEY, STEPS_STORAGE_KEY]);
		expect(setItem.mock.calls[0]?.[1]).toBe(V1_RECORD.replace(/\s/gu, ''));
		const written = new Map(setItem.mock.calls.map(([key, value]) => [key, value]));
		expect(
			readKeyboardShortcutSteps(
				storageWith(Object.fromEntries(written)),
				SCOPED_DECLARATIONS,
				'standard',
			),
		).toEqual({ issue: null, overrides: [WINDOW_OVERRIDE], scopedOverrides });

		// v2 is never newer than v1.
		const refused = vi.fn<(key: string, value: string) => void>(() => {
			throw new Error('quota');
		});
		expect(
			writeKeyboardShortcutSteps(
				{ getItem: () => null, setItem: refused },
				[WINDOW_OVERRIDE],
				scopedOverrides,
			),
		).toBe(false);
		expect(refused.mock.calls.map(([key]) => key)).toEqual([STORAGE_KEY]);
	});

	it('restores defaults from a v2 record no key press could follow', () => {
		const invalidRecords = [
			// The window scope admits no sequence.
			[{ shortcutId: 'workbench.file-bar.toggle', steps: FILE_BAR_SEQUENCE }],
			// Inside the File Bar a lone Mod+K always starts a sequence.
			[{ shortcutId: 'workbench.file-bar.toggle.in-file-bar', steps: [FILE_BAR_SEQUENCE[0]] }],
			// A window shortcut has one step.
			[{ shortcutId: 'workbench.search.all.open', steps: FILE_BAR_SEQUENCE }],
			// The window scope holds one shortcut the person set on these keys already.
			[
				{
					shortcutId: 'workbench.file-bar.toggle',
					steps: [{ code: 'KeyJ', modifiers: ['mod', 'alt'] }],
				},
				{
					shortcutId: 'workbench.search.all.open',
					steps: [{ code: 'KeyJ', modifiers: ['mod', 'alt'] }],
				},
			],
			[
				{ shortcutId: 'workbench.file-bar.toggle.in-file-bar', steps: FILE_BAR_SEQUENCE },
				{
					shortcutId: 'workbench.file-bar.toggle',
					steps: [{ code: 'KeyJ', modifiers: ['mod', 'alt'] }],
				},
			],
		];
		for (const overrides of invalidRecords) {
			expect(
				readKeyboardShortcutSteps(
					storageWith({ [STEPS_STORAGE_KEY]: JSON.stringify({ overrides, version: 2 }) }),
					SCOPED_DECLARATIONS,
					'standard',
				),
			).toEqual({ issue: 'invalid-record', overrides: [], scopedOverrides: [] });
		}
	});
});

function storageWith(records: Readonly<Record<string, string>>): {
	readonly getItem: (key: string) => string | null;
	readonly setItem: (key: string, value: string) => void;
} {
	return {
		getItem: (key) => records[key] ?? null,
		setItem: () => undefined,
	};
}
