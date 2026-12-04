import { z } from 'zod';

import {
	FILE_RECORD_WORKSPACE_SHAPE,
	fileRecordWorkspace,
	isFileRecordOf,
	isFileRecordOfWorkspace,
	type FileRecordStorage,
} from '../../file-session';
import {
	QUICK_OPEN_HISTORY_LIMIT,
	QUICK_OPEN_PUT_AWAY_LIMIT,
	type QuickOpenHistory,
} from './quick-open-history';

/**
 * Each Workspace's Quick Open history, kept on this device as VS Code keeps its editor history with
 * the workspace, so the recently opened files list again in the next run; losing the record only
 * empties the list. It holds paths of files the person opened, never their content, within the
 * bounds below.
 */
const QUICK_OPEN_HISTORY_STORAGE_KEY = 'orchbee:file-search:quick-open-history:v1';
/** The Workspaces the record keeps, most recently changed first. */
const MAXIMUM_STORED_WORKSPACES = 50;
/** Longer than any path a filesystem names, so such a file is not saved. */
const MAXIMUM_PATH_LENGTH = 4096;
/**
 * The serialized record's length at most, a small share of the storage every record of the origin
 * shares: past it the least recently changed Workspaces go, then the saved one's oldest put-away
 * files, then its oldest files.
 */
const MAXIMUM_RECORD_LENGTH = 500_000;

const StoredPathSchema = z.string().min(1).max(MAXIMUM_PATH_LENGTH);

const StoredHistorySchema = z.strictObject({
	workspaces: z
		.array(
			z.strictObject({
				...FILE_RECORD_WORKSPACE_SHAPE,
				entries: z
					.array(z.strictObject({ key: StoredPathSchema, path: StoredPathSchema }))
					.max(QUICK_OPEN_HISTORY_LIMIT),
				putAway: z
					.array(
						z.strictObject({
							entries: z.array(StoredPathSchema).min(1).max(QUICK_OPEN_HISTORY_LIMIT),
							root: StoredPathSchema,
						}),
					)
					.max(QUICK_OPEN_PUT_AWAY_LIMIT),
				scope: StoredPathSchema.nullable(),
			}),
		)
		.max(MAXIMUM_STORED_WORKSPACES),
});

type StoredHistory = z.output<typeof StoredHistorySchema>;
type StoredWorkspace = StoredHistory['workspaces'][number];

const RECORD_FRAME_LENGTH = JSON.stringify({ workspaces: [] }).length;

function readStored(storage: FileRecordStorage): StoredHistory | null {
	try {
		const serializedValue = storage.getItem(QUICK_OPEN_HISTORY_STORAGE_KEY);
		if (serializedValue === null) return null;
		const result = StoredHistorySchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : null;
	} catch {
		return null;
	}
}

function writeStored(storage: FileRecordStorage, workspaces: StoredWorkspace[]): void {
	const result = StoredHistorySchema.safeParse({ workspaces });
	if (!result.success) return;
	try {
		storage.setItem(QUICK_OPEN_HISTORY_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local view memory is best effort and must not block the interface.
	}
}

/** The Workspace being saved, giving up its oldest files while it alone is too long. */
function fitted(workspace: StoredWorkspace): StoredWorkspace {
	let { entries, putAway } = workspace;
	const lengthOf = (): number =>
		RECORD_FRAME_LENGTH + JSON.stringify({ ...workspace, entries, putAway }).length;
	while (putAway.length > 0 && lengthOf() > MAXIMUM_RECORD_LENGTH) putAway = putAway.slice(0, -1);
	while (entries.length > 0 && lengthOf() > MAXIMUM_RECORD_LENGTH) {
		entries = entries.slice(0, Math.floor(entries.length / 2));
	}
	return { ...workspace, entries, putAway };
}

/** The Workspaces that fit the record's length, most recently changed first. */
function withinLength(
	saved: StoredWorkspace,
	others: readonly StoredWorkspace[],
): StoredWorkspace[] {
	const first = fitted(saved);
	const kept = [first];
	let length = RECORD_FRAME_LENGTH + JSON.stringify(first).length;
	for (const workspace of others.slice(0, MAXIMUM_STORED_WORKSPACES - 1)) {
		length += JSON.stringify(workspace).length + 1;
		if (length > MAXIMUM_RECORD_LENGTH) break;
		kept.push(workspace);
	}
	return kept;
}

/** A Workspace's history as this device last saved it; null where it saved none. */
export function readQuickOpenHistory(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
): QuickOpenHistory | null {
	if (storage === undefined) return null;
	const stored = readStored(storage)?.workspaces.find((entry) =>
		isFileRecordOf(storage, workspaceId, entry),
	);
	if (stored === undefined) return null;
	return { entries: stored.entries, putAway: stored.putAway, scope: stored.scope };
}

/** Saves a Workspace's history as the most recently changed, within the record's bounds. */
export function writeQuickOpenHistory(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	history: QuickOpenHistory,
): void {
	if (storage === undefined) return;
	const others = (readStored(storage)?.workspaces ?? []).filter(
		(entry) => !isFileRecordOf(storage, workspaceId, entry),
	);
	const kept = (path: string): boolean => path.length > 0 && path.length <= MAXIMUM_PATH_LENGTH;
	const saved: StoredWorkspace = {
		...fileRecordWorkspace(storage, workspaceId),
		entries: history.entries
			.filter(({ key, path }) => kept(key) && kept(path))
			.slice(0, QUICK_OPEN_HISTORY_LIMIT)
			.map(({ key, path }) => ({ key, path })),
		putAway: history.putAway
			.map(({ entries, root }) => ({
				entries: entries.filter(kept).slice(0, QUICK_OPEN_HISTORY_LIMIT),
				root,
			}))
			.filter(({ entries, root }) => entries.length > 0 && kept(root))
			.slice(0, QUICK_OPEN_PUT_AWAY_LIMIT),
		scope: history.scope !== null && kept(history.scope) ? history.scope : null,
	};
	writeStored(storage, withinLength(saved, others));
}

/** Drops what the record keeps of Workspaces that no longer exist. */
export function forgetQuickOpenHistory(
	storage: FileRecordStorage | undefined,
	workspaceIds: readonly string[],
): void {
	if (storage === undefined || workspaceIds.length === 0) return;
	const stored = readStored(storage);
	if (stored === null) return;
	const kept = stored.workspaces.filter(
		(entry) =>
			!workspaceIds.some((workspaceId) => isFileRecordOfWorkspace(storage, workspaceId, entry)),
	);
	if (kept.length < stored.workspaces.length) writeStored(storage, kept);
}
