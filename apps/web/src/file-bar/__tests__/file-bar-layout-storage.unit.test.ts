import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_FILE_BAR_LAYOUT, type FileBarLayout } from '../file-bar-layout';
import { readFileBarLayout, writeFileBarLayout } from '../file-bar-layout-storage';

const STORED_LAYOUT: FileBarLayout = {
	activeView: 'source-control',
	hiddenToggles: ['explorer'],
	visible: true,
	width: 360,
};

function storageHolding(value: string | null) {
	let storedValue = value;
	return {
		getItem: () => storedValue,
		setItem: vi.fn<(key: string, value: string) => void>((_key, nextValue) => {
			storedValue = nextValue;
		}),
	};
}

describe('File Bar layout storage', () => {
	it.each([
		null,
		'not-json',
		'null',
		'360',
		'{"activeView":"explorer","hiddenToggles":[],"visible":true}',
		'{"activeView":"explorer","visible":true,"width":360}',
		'{"activeView":"explorer","hiddenToggles":[],"visible":true,"width":360,"extra":true}',
		'{"activeView":"timeline","hiddenToggles":[],"visible":true,"width":360}',
		'{"activeView":"explorer","hiddenToggles":["timeline"],"visible":true,"width":360}',
		'{"activeView":"explorer","hiddenToggles":["explorer","explorer"],"visible":true,"width":360}',
		'{"activeView":"explorer","hiddenToggles":["explorer","search","source-control"],"visible":true,"width":360}',
		'{"activeView":"explorer","hiddenToggles":[],"visible":"yes","width":360}',
		'{"activeView":"explorer","hiddenToggles":[],"visible":true,"width":0}',
		'{"activeView":"explorer","hiddenToggles":[],"visible":true,"width":100000}',
		'{"activeView":"explorer","hiddenToggles":[],"visible":true,"width":300.5}',
	])('restores the defaults from %s', (storedValue) => {
		expect(readFileBarLayout(storageHolding(storedValue))).toEqual(DEFAULT_FILE_BAR_LAYOUT);
	});

	it('restores a layout it wrote, at any width a window shows', () => {
		const storage = storageHolding(null);
		const wide = { ...STORED_LAYOUT, width: 1200 };

		writeFileBarLayout(storage, wide);

		expect(readFileBarLayout(storage)).toEqual(wide);
	});

	it('starts from the layout an earlier release kept', () => {
		const earlier = JSON.stringify(STORED_LAYOUT);
		const storage = {
			getItem: (key: string) => (key === 'orchbee:file-bar:layout:v1' ? earlier : null),
			setItem: vi.fn<(key: string, value: string) => void>(),
		};

		expect(readFileBarLayout(storage)).toEqual(STORED_LAYOUT);
	});

	it.each([Number.NaN, Number.POSITIVE_INFINITY, 0, 100_000, 300.5])(
		'keeps the stored layout when asked to write the width %s',
		(width) => {
			const storage = storageHolding(JSON.stringify(STORED_LAYOUT));

			writeFileBarLayout(storage, { ...DEFAULT_FILE_BAR_LAYOUT, width });

			expect(storage.setItem).not.toHaveBeenCalled();
			expect(readFileBarLayout(storage)).toEqual(STORED_LAYOUT);
		},
	);

	it('falls back without throwing when storage is unavailable', () => {
		const unavailableStorage = {
			getItem: () => {
				throw new Error('Storage is unavailable');
			},
			setItem: () => {
				throw new Error('Storage is unavailable');
			},
		};

		expect(readFileBarLayout(unavailableStorage)).toEqual(DEFAULT_FILE_BAR_LAYOUT);
		expect(readFileBarLayout(undefined)).toEqual(DEFAULT_FILE_BAR_LAYOUT);
		expect(() => writeFileBarLayout(unavailableStorage, STORED_LAYOUT)).not.toThrow();
	});
});
