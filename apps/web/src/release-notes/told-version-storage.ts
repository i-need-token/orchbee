import { z } from 'zod';

const TOLD_VERSION_STORAGE_KEY = 'orchbee:release-notes:told-version:v1';
const StoredToldVersionSchema = z.strictObject({ version: z.string().min(1).max(64) });

export type ToldVersionStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * The newest version this device was told of or started with; null where no record says so, and
 * undefined where the device keeps no records.
 */
export function readToldVersion(storage: ToldVersionStorage): string | null | undefined {
	let value: string | null;
	try {
		value = storage.getItem(TOLD_VERSION_STORAGE_KEY);
	} catch {
		return undefined;
	}
	if (value === null) return null;
	try {
		const result = StoredToldVersionSchema.safeParse(JSON.parse(value));
		return result.success ? result.data.version : null;
	} catch {
		return null;
	}
}

export function writeToldVersion(storage: ToldVersionStorage, version: string): void {
	try {
		storage.setItem(TOLD_VERSION_STORAGE_KEY, JSON.stringify({ version }));
	} catch {
		// The next window then tells of the version once more.
	}
}
