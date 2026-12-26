import { describe, expect, it, vi } from 'vitest';

import {
	readFloatingFramePipPosition,
	readFloatingFramePipSize,
	writeFloatingFramePipPosition,
	writeFloatingFramePipSize,
} from '../floating-frame-storage';
import type { FloatingFramePipPosition, FloatingFramePipSize } from '../floating-frame-pip';

const STORED_POSITION: FloatingFramePipPosition = {
	corner: 'top-left',
	within: 'window',
	x: 40,
	y: 12,
};
const STORED_SIZE: FloatingFramePipSize = { height: 300, width: 480 };

function storageHolding(value: string | null) {
	let storedValue = value;
	return {
		getItem: () => storedValue,
		setItem: vi.fn<(key: string, value: string) => void>((_key, nextValue) => {
			storedValue = nextValue;
		}),
	};
}

describe('picture-in-picture position storage', () => {
	it.each([
		null,
		'not-json',
		'null',
		'{"corner":"top-left","within":"window","x":40}',
		'{"corner":"top-left","within":"window","x":40,"y":12,"extra":true}',
		'{"corner":"middle","within":"window","x":40,"y":12}',
		'{"corner":"top-left","within":"sidebar","x":40,"y":12}',
		'{"corner":"top-left","within":"window","x":-1,"y":12}',
		'{"corner":"top-left","within":"window","x":40,"y":100001}',
		'{"corner":"top-left","within":"window","x":40.5,"y":12}',
	])('places picture-in-picture at its first corner from %s', (storedValue) => {
		expect(readFloatingFramePipPosition(storageHolding(storedValue))).toBeNull();
	});

	it('restores a position it wrote under the canonical key', () => {
		const storage = storageHolding(null);

		writeFloatingFramePipPosition(storage, STORED_POSITION);

		expect(storage.setItem).toHaveBeenCalledWith(
			'orchbee:file-overlay:pip-position:v2',
			'{"corner":"top-left","within":"window","x":40,"y":12}',
		);
		expect(readFloatingFramePipPosition(storage)).toEqual(STORED_POSITION);
	});

	it('reads what an earlier release kept as a corner of the terminal area, and leaves it', () => {
		const records = new Map([
			['orchbee:file-overlay:pip-position:v1', '{"corner":"bottom-right","x":24,"y":20}'],
		]);
		const storage = {
			getItem: (key: string) => records.get(key) ?? null,
			setItem: (key: string, value: string) => void records.set(key, value),
		};

		expect(readFloatingFramePipPosition(storage)).toEqual({
			corner: 'bottom-right',
			within: 'terminal',
			x: 24,
			y: 20,
		});

		writeFloatingFramePipPosition(storage, STORED_POSITION);

		expect(readFloatingFramePipPosition(storage)).toEqual(STORED_POSITION);
		expect(records.get('orchbee:file-overlay:pip-position:v1')).toBe(
			'{"corner":"bottom-right","x":24,"y":20}',
		);
	});

	it('keeps the stored position when asked to write one it cannot hold', () => {
		const storage = storageHolding(JSON.stringify(STORED_POSITION));

		writeFloatingFramePipPosition(storage, {
			corner: 'bottom-right',
			within: 'window',
			x: Number.NaN,
			y: 0,
		});

		expect(storage.setItem).not.toHaveBeenCalled();
		expect(readFloatingFramePipPosition(storage)).toEqual(STORED_POSITION);
	});

	it('falls back without throwing when storage is unavailable', () => {
		const unavailableStorage = {
			getItem: () => {
				throw new Error('Storage is unavailable');
			},
			setItem: () => {
				throw new Error('Storage is unavailable');
			},
		};

		expect(readFloatingFramePipPosition(unavailableStorage)).toBeNull();
		expect(readFloatingFramePipPosition(undefined)).toBeNull();
		expect(() => writeFloatingFramePipPosition(unavailableStorage, STORED_POSITION)).not.toThrow();
		expect(readFloatingFramePipSize(unavailableStorage)).toBeNull();
		expect(readFloatingFramePipSize(undefined)).toBeNull();
		expect(() => writeFloatingFramePipSize(unavailableStorage, STORED_SIZE)).not.toThrow();
	});
});

describe('picture-in-picture size storage', () => {
	it.each([
		null,
		'not-json',
		'{"width":480}',
		'{"height":300,"width":480,"extra":true}',
		'{"height":119,"width":480}',
		'{"height":300,"width":199}',
		'{"height":300,"width":100001}',
		'{"height":300.5,"width":480}',
	])('lets the window size picture-in-picture from %s', (storedValue) => {
		expect(readFloatingFramePipSize(storageHolding(storedValue))).toBeNull();
	});

	it('restores a size it wrote under the canonical key', () => {
		const storage = storageHolding(null);

		writeFloatingFramePipSize(storage, STORED_SIZE);

		expect(storage.setItem).toHaveBeenCalledWith(
			'orchbee:file-overlay:pip-size:v1',
			'{"height":300,"width":480}',
		);
		expect(readFloatingFramePipSize(storage)).toEqual(STORED_SIZE);
	});

	it('keeps the stored size when asked to write one it cannot hold', () => {
		const storage = storageHolding(JSON.stringify(STORED_SIZE));

		writeFloatingFramePipSize(storage, { height: 100, width: 150 });

		expect(storage.setItem).not.toHaveBeenCalled();
		expect(readFloatingFramePipSize(storage)).toEqual(STORED_SIZE);
	});
});
