import { compareReleaseVersions } from '@orchbee/release-notes';

import { readToldVersion, writeToldVersion, type ToldVersionStorage } from './told-version-storage';

interface UpdatedVersion {
	/** The version the device knew before; null where it kept no record yet. */
	readonly since: string | null;
	/** Records that the person was told, so that no window of this device tells them again. */
	readonly told: () => void;
	readonly version: string;
}

/**
 * The version this device was updated to and has not been told of: `running`, where the device knew
 * an older one. A device without a record is new to Orchbee, whose first version is no news, unless
 * it was `usedBefore`, by a version that kept no record yet.
 */
export function readUpdatedVersion(
	storage: ToldVersionStorage,
	running: string,
	usedBefore: boolean,
): UpdatedVersion | undefined {
	const known = readToldVersion(storage);
	if (known === undefined) return undefined;
	const told = (): void => writeToldVersion(storage, running);
	if (known === null && !usedBefore) {
		told();
		return undefined;
	}
	return known === null || compareReleaseVersions(running, known) > 0
		? { since: known, told, version: running }
		: undefined;
}
