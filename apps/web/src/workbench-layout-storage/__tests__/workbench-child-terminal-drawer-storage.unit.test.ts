import { describe, expect, it, vi } from 'vitest';

import {
	readWorkbenchChildTerminalDrawerStart,
	writeWorkbenchChildTerminalDrawerStart,
} from '../workbench-child-terminal-drawer-storage';

describe('Workbench child terminal drawer storage', () => {
	it('restores only a valid versioned share', () => {
		for (const [storedValue, expectedStart] of [
			[null, null],
			['not-json', null],
			['0.5', null],
			['{"start":"0.5"}', null],
			['{"start":1.5}', null],
			['{"start":-0.1}', null],
			['{"start":0.5,"extra":true}', null],
			['{"start":0.5}', 0.5],
		] as const) {
			expect(
				readWorkbenchChildTerminalDrawerStart({
					getItem: () => storedValue,
					setItem: () => undefined,
				}),
			).toBe(expectedStart);
		}
	});

	it('writes a share under the canonical key and refuses one outside the area', () => {
		const setItem = vi.fn<(key: string, value: string) => void>();
		const storage = { getItem: () => null, setItem };

		writeWorkbenchChildTerminalDrawerStart(storage, 0.25);
		writeWorkbenchChildTerminalDrawerStart(storage, 1.25);

		expect(setItem).toHaveBeenCalledOnce();
		expect(setItem).toHaveBeenCalledWith(
			'orchbee:workbench:child-terminal-drawer:v1',
			'{"start":0.25}',
		);
	});

	it('treats unavailable storage as a recoverable boundary failure', () => {
		const unavailableStorage = {
			getItem: () => {
				throw new Error('Storage is unavailable');
			},
			setItem: () => {
				throw new Error('Storage is unavailable');
			},
		};

		expect(readWorkbenchChildTerminalDrawerStart(unavailableStorage)).toBeNull();
		expect(() => writeWorkbenchChildTerminalDrawerStart(unavailableStorage, 0.5)).not.toThrow();
	});
});
