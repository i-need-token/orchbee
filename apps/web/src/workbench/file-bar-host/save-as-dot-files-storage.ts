import { z } from 'zod';

import {
	FILE_RECORD_WORKSPACE_SHAPE,
	fileRecordWorkspace,
	isFileRecordOf,
	type FileRecordStorage,
} from '../../file-session';

/**
 * The Workspaces whose Save As picker leaves out the names that start with a dot, kept on this device
 * as VS Code keeps that choice per workspace; losing the record only lists those names again.
 */
const SAVE_AS_DOT_FILES_STORAGE_KEY = 'orchbee:file-saves:hidden-dot-files:v1';
/** The Workspaces the record keeps, most recently chosen first. */
const MAXIMUM_STORED_WORKSPACES = 50;

const StoredDotFilesSchema = z.strictObject({
	workspaces: z.array(z.strictObject(FILE_RECORD_WORKSPACE_SHAPE)).max(MAXIMUM_STORED_WORKSPACES),
});

type StoredWorkspace = z.output<typeof StoredDotFilesSchema>['workspaces'][number];

function readStored(storage: FileRecordStorage): readonly StoredWorkspace[] {
	try {
		const serializedValue = storage.getItem(SAVE_AS_DOT_FILES_STORAGE_KEY);
		if (serializedValue === null) return [];
		const result = StoredDotFilesSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.workspaces : [];
	} catch {
		return [];
	}
}

/** Whether the Workspace's Save As picker leaves out the names that start with a dot. */
export function readDotFilesHidden(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
): boolean {
	if (storage === undefined) return false;
	return readStored(storage).some((entry) => isFileRecordOf(storage, workspaceId, entry));
}

/** Keeps the Workspace's choice; a write the device refuses leaves it for the open picker only. */
export function writeDotFilesHidden(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	hidden: boolean,
): void {
	if (storage === undefined) return;
	const others = readStored(storage).filter(
		(entry) => !isFileRecordOf(storage, workspaceId, entry),
	);
	const workspaces = hidden
		? [fileRecordWorkspace(storage, workspaceId), ...others].slice(0, MAXIMUM_STORED_WORKSPACES)
		: others;
	const result = StoredDotFilesSchema.safeParse({ workspaces });
	if (!result.success) return;
	try {
		storage.setItem(SAVE_AS_DOT_FILES_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local preference persistence is best effort and must not block the interface.
	}
}
