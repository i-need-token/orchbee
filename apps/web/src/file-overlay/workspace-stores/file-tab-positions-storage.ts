import { z } from 'zod';

import { CodeEditorViewPositionSchema, type CodeEditorViewPosition } from '../../code-editor';
import {
	FILE_RECORD_WORKSPACE_SHAPE,
	fileRecordWorkspace,
	isFileRecordOf,
	isFileRecordOfWorkspace,
	type FileRecordStorage,
} from '../../file-session';

/**
 * Where each Workspace's tabs were left, kept on this device so that the tabs that come back in the
 * next run show where they were, as VS Code keeps its editors' view states; losing the record only
 * shows them from their start. It holds the tabs' ids, which name their files, and numbers, never
 * file content, within the bounds below.
 */
const FILE_TAB_POSITIONS_STORAGE_KEY = 'orchbee:file-overlay:tab-positions:v1';
/** The Workspaces the record keeps, most recently changed first. */
const MAXIMUM_STORED_WORKSPACES = 50;
/** The tabs it keeps of one Workspace, as many as VS Code keeps view states of one editor group. */
const MAXIMUM_STORED_TABS = 100;
/** A change's id names two sides by their files' keys, which can be twice as long as a path. */
const MAXIMUM_ID_LENGTH = 20_000;
/**
 * The serialized record's length at most, a small share of the storage every record of the origin
 * shares: past it the least recently changed Workspaces go, then the saved one's last tabs.
 */
const MAXIMUM_RECORD_LENGTH = 500_000;

const StoredTabSchema = z.strictObject({
	id: z.string().min(1).max(MAXIMUM_ID_LENGTH),
	position: CodeEditorViewPositionSchema,
});

const StoredPositionsSchema = z.strictObject({
	workspaces: z
		.array(
			z.strictObject({
				...FILE_RECORD_WORKSPACE_SHAPE,
				tabs: z.array(StoredTabSchema).min(1).max(MAXIMUM_STORED_TABS),
			}),
		)
		.max(MAXIMUM_STORED_WORKSPACES),
});

type StoredTab = z.output<typeof StoredTabSchema>;
type StoredWorkspace = z.output<typeof StoredPositionsSchema>['workspaces'][number];

const RECORD_FRAME_LENGTH = JSON.stringify({ workspaces: [] }).length;

function readStored(storage: FileRecordStorage): readonly StoredWorkspace[] {
	try {
		const serializedValue = storage.getItem(FILE_TAB_POSITIONS_STORAGE_KEY);
		if (serializedValue === null) return [];
		const result = StoredPositionsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.workspaces : [];
	} catch {
		return [];
	}
}

function writeStored(storage: FileRecordStorage, workspaces: readonly StoredWorkspace[]): void {
	const result = StoredPositionsSchema.safeParse({ workspaces });
	if (!result.success) return;
	try {
		storage.setItem(FILE_TAB_POSITIONS_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local view memory is best effort and must not block the interface.
	}
}

/** The Workspaces that fit the record's length, the saved one, with the tabs that fit, first. */
function withinLength(
	saved: StoredWorkspace,
	others: readonly StoredWorkspace[],
): StoredWorkspace[] {
	let { tabs } = saved;
	const lengthOf = (): number => RECORD_FRAME_LENGTH + JSON.stringify({ ...saved, tabs }).length;
	while (tabs.length > 1 && lengthOf() > MAXIMUM_RECORD_LENGTH) {
		tabs = tabs.slice(0, Math.floor(tabs.length / 2));
	}
	const kept = [{ ...saved, tabs }];
	let length = lengthOf();
	for (const workspace of others.slice(0, MAXIMUM_STORED_WORKSPACES - 1)) {
		length += JSON.stringify(workspace).length + 1;
		if (length > MAXIMUM_RECORD_LENGTH) break;
		kept.push(workspace);
	}
	return kept;
}

/** Where this device last kept that a Workspace's tabs were, by their ids. */
export function readFileTabPositions(
	storage: FileRecordStorage,
	workspaceId: string,
): ReadonlyMap<string, CodeEditorViewPosition> {
	const stored = readStored(storage).find((entry) => isFileRecordOf(storage, workspaceId, entry));
	return new Map(stored?.tabs.map(({ id, position }) => [id, position]));
}

/**
 * Keeps where a Workspace's tabs are, as the most recently changed, in place of what the record kept
 * of it; the same positions as before write nothing.
 */
export function writeFileTabPositions(
	storage: FileRecordStorage,
	workspaceId: string,
	positions: ReadonlyMap<string, CodeEditorViewPosition>,
): void {
	const tabs = [...positions]
		.flatMap(([id, position]): StoredTab[] => {
			const result = StoredTabSchema.safeParse({ id, position });
			return result.success ? [result.data] : [];
		})
		.slice(0, MAXIMUM_STORED_TABS);
	const stored = readStored(storage);
	const before = stored.find((entry) => isFileRecordOf(storage, workspaceId, entry));
	if (JSON.stringify(tabs) === JSON.stringify(before?.tabs ?? [])) return;
	const others = stored.filter((entry) => entry !== before);
	const saved = { ...fileRecordWorkspace(storage, workspaceId), tabs };
	writeStored(storage, tabs.length === 0 ? others : withinLength(saved, others));
}

/** Drops what the record keeps of Workspaces that no longer exist. */
export function forgetFileTabPositions(
	storage: FileRecordStorage,
	workspaceIds: readonly string[],
): void {
	const stored = readStored(storage);
	const kept = stored.filter(
		(entry) =>
			!workspaceIds.some((workspaceId) => isFileRecordOfWorkspace(storage, workspaceId, entry)),
	);
	if (kept.length < stored.length) writeStored(storage, kept);
}
