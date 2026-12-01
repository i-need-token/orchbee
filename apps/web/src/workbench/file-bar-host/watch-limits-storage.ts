import { z } from 'zod';

import {
	FILE_RECORD_WORKSPACE_SHAPE,
	fileRecordWorkspace,
	isFileRecordOf,
	type FileRecordStorage,
} from '../../file-session';

/**
 * The Workspaces whose person chose Don't Show Again on the warning that the limit on watches was
 * reached, kept on this device as VS Code keeps that choice per workspace; losing the record only
 * shows the warning again.
 */
const WATCH_LIMITS_STORAGE_KEY = 'orchbee:file-bar:ignored-watch-limits:v1';
/** The Workspaces the record keeps, most recently answered first. */
const MAXIMUM_STORED_WORKSPACES = 50;

const StoredWatchLimitsSchema = z.strictObject({
	workspaces: z.array(z.strictObject(FILE_RECORD_WORKSPACE_SHAPE)).max(MAXIMUM_STORED_WORKSPACES),
});

type StoredWorkspace = z.output<typeof StoredWatchLimitsSchema>['workspaces'][number];

function readStored(storage: FileRecordStorage): readonly StoredWorkspace[] {
	try {
		const serializedValue = storage.getItem(WATCH_LIMITS_STORAGE_KEY);
		if (serializedValue === null) return [];
		const result = StoredWatchLimitsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.workspaces : [];
	} catch {
		return [];
	}
}

/** Whether the Workspace's person chose Don't Show Again. */
export function readWatchLimitIgnored(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
): boolean {
	if (storage === undefined) return false;
	return readStored(storage).some((entry) => isFileRecordOf(storage, workspaceId, entry));
}

/** Keeps the Workspace's Don't Show Again; a write the device refuses leaves it for this run only. */
export function writeWatchLimitIgnored(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
): void {
	if (storage === undefined) return;
	const others = readStored(storage).filter(
		(entry) => !isFileRecordOf(storage, workspaceId, entry),
	);
	const workspaces = [fileRecordWorkspace(storage, workspaceId), ...others].slice(
		0,
		MAXIMUM_STORED_WORKSPACES,
	);
	const result = StoredWatchLimitsSchema.safeParse({ workspaces });
	if (!result.success) return;
	try {
		storage.setItem(WATCH_LIMITS_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local preference persistence is best effort and must not block the interface.
	}
}
