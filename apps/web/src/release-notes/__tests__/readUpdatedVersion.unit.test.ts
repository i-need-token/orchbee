import { describe, expect, it } from 'vitest';

import { readUpdatedVersion } from '../readUpdatedVersion';

function device(record?: string): Pick<Storage, 'getItem' | 'setItem'> {
	const records = new Map<string, string>();
	return {
		getItem: (key) => records.get(key) ?? record ?? null,
		setItem: (key, value) => {
			records.set(key, value);
		},
	};
}

describe('readUpdatedVersion', () => {
	it('tells a device of each newer version until it was told, and never of an older one', () => {
		const storage = device();
		expect(readUpdatedVersion(storage, '0.1.0-beta.9', false)).toBeUndefined();
		// A window that closed before the person read the line leaves it to the next one.
		expect(readUpdatedVersion(storage, '0.1.0-beta.10', true)?.version).toBe('0.1.0-beta.10');
		readUpdatedVersion(storage, '0.1.0-beta.10', true)?.told();
		expect(readUpdatedVersion(storage, '0.1.0-beta.10', true)).toBeUndefined();
		expect(readUpdatedVersion(storage, '0.1.0-beta.9', true)).toBeUndefined();
		expect(readUpdatedVersion(storage, '0.1.0-beta.10', true)).toBeUndefined();
		expect(readUpdatedVersion(storage, '0.1.0', true)?.version).toBe('0.1.0');
	});

	it('takes a device without a record for a new one, unless Orchbee was used there before', () => {
		const storage = device();
		expect(readUpdatedVersion(storage, '0.1.0-beta.37', true)?.version).toBe('0.1.0-beta.37');
		expect(readUpdatedVersion(storage, '0.1.0-beta.37', false)).toBeUndefined();
		expect(readUpdatedVersion(storage, '0.1.0-beta.37', true)).toBeUndefined();
	});

	it('reads a record it does not know as none, and says nothing where none can be kept', () => {
		for (const record of ['beta.36', '{"version":7}', '{"version":"0.1.0","seen":true}']) {
			expect(readUpdatedVersion(device(record), '0.1.0', true)?.version).toBe('0.1.0');
		}
		const refusing = {
			getItem: () => {
				throw new Error('Browser preference storage is unavailable.');
			},
			setItem: () => undefined,
		};
		expect(readUpdatedVersion(refusing, '0.1.0', true)).toBeUndefined();
	});
});
