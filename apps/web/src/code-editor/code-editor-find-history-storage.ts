import { z } from 'zod';

import {
	FILE_RECORD_WORKSPACE_SHAPE,
	fileRecordWorkspace,
	isFileRecordOf,
	isFileRecordOfWorkspace,
	type FileRecordStorage,
} from '../file-session';
import {
	CODE_EDITOR_FIND_HISTORY_LIMIT,
	CODE_EDITOR_FIND_OPTIONS,
	EMPTY_CODE_EDITOR_FIND_RECORD,
	type CodeEditorFindRecord,
} from './code-editor-find-history';

/**
 * What the boxes of each Workspace's find widgets held and which of their options are on, kept on this
 * device as VS Code keeps them with the workspace; losing the record only empties what the boxes offer
 * and turns the options off. It holds what the person searched for and replaced it with in file editors,
 * never the text of a file, within the bounds below.
 */
const FIND_HISTORY_STORAGE_KEY = 'orchbee:code-editor:find-history:v1';
/** The Workspaces the record keeps, most recently changed first. */
const MAXIMUM_STORED_WORKSPACES = 50;
/** Longer than what people search for, so a text past it is not saved. */
const MAXIMUM_TEXT_LENGTH = 4096;
/**
 * The serialized record's length at most, a small share of the storage every record of the origin
 * shares: past it the least recently changed Workspaces go, then the saved one's oldest texts.
 */
const MAXIMUM_RECORD_LENGTH = 500_000;

const StoredTextsSchema = z
	.array(z.string().min(1).max(MAXIMUM_TEXT_LENGTH))
	.max(CODE_EDITOR_FIND_HISTORY_LIMIT);

const StoredFindHistorySchema = z.strictObject({
	workspaces: z
		.array(
			z.strictObject({
				...FILE_RECORD_WORKSPACE_SHAPE,
				find: StoredTextsSchema,
				options: z.array(z.enum(CODE_EDITOR_FIND_OPTIONS)).max(CODE_EDITOR_FIND_OPTIONS.length),
				replace: StoredTextsSchema,
			}),
		)
		.max(MAXIMUM_STORED_WORKSPACES),
});

type StoredWorkspace = z.output<typeof StoredFindHistorySchema>['workspaces'][number];

const RECORD_FRAME_LENGTH = JSON.stringify({ workspaces: [] }).length;

function readStored(storage: FileRecordStorage): readonly StoredWorkspace[] {
	try {
		const serializedValue = storage.getItem(FIND_HISTORY_STORAGE_KEY);
		if (serializedValue === null) return [];
		const result = StoredFindHistorySchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.workspaces : [];
	} catch {
		return [];
	}
}

function writeStored(storage: FileRecordStorage, workspaces: readonly StoredWorkspace[]): void {
	const result = StoredFindHistorySchema.safeParse({ workspaces });
	if (!result.success) return;
	try {
		storage.setItem(FIND_HISTORY_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local view memory is best effort and must not block the interface.
	}
}

/** The Workspace being saved, giving up the older half of its texts while it alone is too long. */
function fitted(workspace: StoredWorkspace): StoredWorkspace {
	let { find, replace } = workspace;
	const newer = (texts: readonly string[]): string[] => texts.slice(Math.ceil(texts.length / 2));
	const lengthOf = (): number =>
		RECORD_FRAME_LENGTH + JSON.stringify({ ...workspace, find, replace }).length;
	while (find.length + replace.length > 0 && lengthOf() > MAXIMUM_RECORD_LENGTH) {
		find = newer(find);
		replace = newer(replace);
	}
	return { ...workspace, find, replace };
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

/** What a Workspace's find widgets keep, as this device last saved it. */
export function readCodeEditorFindHistory(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
): CodeEditorFindRecord {
	if (storage === undefined) return EMPTY_CODE_EDITOR_FIND_RECORD;
	const stored = readStored(storage).find((entry) => isFileRecordOf(storage, workspaceId, entry));
	if (stored === undefined) return EMPTY_CODE_EDITOR_FIND_RECORD;
	const { find, options, replace } = stored;
	return { find, options, replace };
}

/** Saves what a Workspace's find widgets keep as the most recently changed, within the record's bounds. */
export function writeCodeEditorFindHistory(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	{ find, options, replace }: CodeEditorFindRecord,
): void {
	if (storage === undefined) return;
	const others = readStored(storage).filter(
		(entry) => !isFileRecordOf(storage, workspaceId, entry),
	);
	const held = (texts: readonly string[]): string[] =>
		texts.filter((text) => text !== '' && text.length <= MAXIMUM_TEXT_LENGTH);
	const saved: StoredWorkspace = {
		...fileRecordWorkspace(storage, workspaceId),
		find: held(find),
		options: [...options],
		replace: held(replace),
	};
	writeStored(storage, withinLength(saved, others));
}

/** Drops what the record keeps of Workspaces that no longer exist. */
export function forgetCodeEditorFindHistory(
	storage: FileRecordStorage | undefined,
	workspaceIds: readonly string[],
): void {
	if (storage === undefined || workspaceIds.length === 0) return;
	const stored = readStored(storage);
	const kept = stored.filter(
		(entry) =>
			!workspaceIds.some((workspaceId) => isFileRecordOfWorkspace(storage, workspaceId, entry)),
	);
	if (kept.length < stored.length) writeStored(storage, kept);
}
