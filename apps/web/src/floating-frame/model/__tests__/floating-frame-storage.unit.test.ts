import { describe, expect, it, vi } from 'vitest';

import {
	forgetFloatingFrameBoxes,
	readFloatingFrameBoxes,
	readFloatingFramePipPosition,
	readFloatingFramePipSize,
	writeFloatingFrameBox,
	writeFloatingFramePipPosition,
	writeFloatingFramePipSize,
} from '../floating-frame-storage';
import type { FloatingFramePipPosition, FloatingFramePipSize } from '../floating-frame-pip';
import type { FloatingFrameBox } from '../floating-frame-regions';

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

const WORKSPACE = 'a'.repeat(32);
const OTHER_WORKSPACE = 'b'.repeat(32);
const BOX: FloatingFrameBox = { height: 480, left: 60, top: 80, width: 900 };
const OTHER_BOX: FloatingFrameBox = { height: 300, left: 400, top: 120, width: 500 };

/** One device's record, as a window of each of its Sessions reads and writes it. */
function deviceRecord(initial: string | null = null) {
	let stored = initial;
	return (session = 'default') => ({
		getItem: () => stored,
		scopeOf: () => ({ machine: 'local', session }),
		setItem: (_key: string, value: string) => {
			stored = value;
		},
	});
}

describe('open frame place storage', () => {
	it.each([
		'not-json',
		'null',
		'{"last":null}',
		'{"last":null,"workspaces":[],"extra":true}',
		'{"last":{"height":480,"left":-1,"top":80,"width":900},"workspaces":[]}',
		'{"last":{"height":480.5,"left":60,"top":80,"width":900},"workspaces":[]}',
		'{"last":null,"workspaces":[{"box":{"height":480,"left":60,"top":80,"width":900},"session":"default","workspaceId":"nope"}]}',
	])('opens every frame where it first stands from %s', (storedValue) => {
		const boxes = readFloatingFrameBoxes(deviceRecord(storedValue)());

		expect(boxes.last).toBeNull();
		expect(boxes.workspaces.size).toBe(0);
	});

	it('gives a Workspace its own place back, and one without its own the last place kept', () => {
		const storage = deviceRecord()();
		writeFloatingFrameBox(storage, WORKSPACE, BOX);
		writeFloatingFrameBox(storage, OTHER_WORKSPACE, OTHER_BOX);

		const boxes = readFloatingFrameBoxes(storage);

		expect(boxes.workspaces.get(WORKSPACE)).toEqual(BOX);
		expect(boxes.workspaces.get(OTHER_WORKSPACE)).toEqual(OTHER_BOX);
		expect(boxes.last).toEqual(OTHER_BOX);
	});

	it("forgets a Workspace's place and the last one once its frame is put back", () => {
		const storage = deviceRecord()();
		writeFloatingFrameBox(storage, WORKSPACE, BOX);
		writeFloatingFrameBox(storage, OTHER_WORKSPACE, OTHER_BOX);

		writeFloatingFrameBox(storage, OTHER_WORKSPACE, null);

		const boxes = readFloatingFrameBoxes(storage);
		expect(boxes.workspaces.has(OTHER_WORKSPACE)).toBe(false);
		expect(boxes.last).toBeNull();
		expect(boxes.workspaces.get(WORKSPACE)).toEqual(BOX);
	});

	it('forgets the places of Workspaces that are gone and keeps the last one', () => {
		const storage = deviceRecord()();
		writeFloatingFrameBox(storage, WORKSPACE, BOX);
		writeFloatingFrameBox(storage, OTHER_WORKSPACE, OTHER_BOX);

		forgetFloatingFrameBoxes(storage, [WORKSPACE]);

		const boxes = readFloatingFrameBoxes(storage);
		expect(boxes.workspaces.has(WORKSPACE)).toBe(false);
		expect(boxes.workspaces.get(OTHER_WORKSPACE)).toEqual(OTHER_BOX);
		expect(boxes.last).toEqual(OTHER_BOX);
	});

	it("keeps another Session's Workspace of the same ID apart", () => {
		const windowOf = deviceRecord();
		writeFloatingFrameBox(windowOf('first'), WORKSPACE, BOX);

		expect(readFloatingFrameBoxes(windowOf('second')).workspaces.size).toBe(0);

		writeFloatingFrameBox(windowOf('second'), WORKSPACE, OTHER_BOX);
		forgetFloatingFrameBoxes(windowOf('second'), [WORKSPACE]);

		expect(readFloatingFrameBoxes(windowOf('first')).workspaces.get(WORKSPACE)).toEqual(BOX);
	});
});
