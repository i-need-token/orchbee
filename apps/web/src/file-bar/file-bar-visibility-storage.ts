import { z } from 'zod';

import { FILE_RECORD_WORKSPACE_SHAPE, type FileRecordStorage } from '../file-session';

/**
 * Whether the File Bar shows docked in each Workspace that has a state of its own, kept on this
 * device so each shows it again as it was left; losing the record only leaves every Workspace as the
 * layout says the File Bar was last left. An entry names its Workspace's Session, outside which a
 * Workspace ID is not unique, and no machine, so a Workspace that changes machine keeps its state.
 */
const FILE_BAR_VISIBILITY_STORAGE_KEY = 'orchbee:file-bar:workspace-visibility:v1';
/**
 * The Workspaces the record keeps, most recently changed first; one that falls out shows the File
 * Bar as it was last left. An entry takes under 100 characters.
 */
const MAXIMUM_STORED_WORKSPACES = 200;

const StoredVisibilitySchema = z.strictObject({
	workspaces: z
		.array(
			z.strictObject({
				session: FILE_RECORD_WORKSPACE_SHAPE.session,
				visible: z.boolean(),
				workspaceId: FILE_RECORD_WORKSPACE_SHAPE.workspaceId,
			}),
		)
		.max(MAXIMUM_STORED_WORKSPACES),
});

type StoredWorkspace = z.output<typeof StoredVisibilitySchema>['workspaces'][number];

function readStored(storage: FileRecordStorage): readonly StoredWorkspace[] {
	try {
		const serializedValue = storage.getItem(FILE_BAR_VISIBILITY_STORAGE_KEY);
		if (serializedValue === null) return [];
		const result = StoredVisibilitySchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.workspaces : [];
	} catch {
		return [];
	}
}

function writeStored(storage: FileRecordStorage, workspaces: readonly StoredWorkspace[]): void {
	const result = StoredVisibilitySchema.safeParse({
		workspaces: workspaces.slice(0, MAXIMUM_STORED_WORKSPACES),
	});
	if (!result.success) return;
	try {
		storage.setItem(FILE_BAR_VISIBILITY_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}

function isOfSession(storage: FileRecordStorage, entry: StoredWorkspace): boolean {
	return entry.session === storage.scopeOf(entry.workspaceId).session;
}

/** The state of its own each Workspace of the window's Session has on this device, by its ID. */
export function readFileBarVisibility(
	storage: FileRecordStorage | undefined,
): ReadonlyMap<string, boolean> {
	const workspaces = new Map<string, boolean>();
	if (storage === undefined) return workspaces;
	for (const entry of readStored(storage)) {
		if (isOfSession(storage, entry) && !workspaces.has(entry.workspaceId)) {
			workspaces.set(entry.workspaceId, entry.visible);
		}
	}
	return workspaces;
}

/** Keeps Workspaces' states as the most recently changed, within the record's bound. */
export function writeFileBarVisibility(
	storage: FileRecordStorage | undefined,
	states: ReadonlyMap<string, boolean>,
): void {
	if (storage === undefined || states.size === 0) return;
	const saved = [...states].map(
		([workspaceId, visible]): StoredWorkspace => ({
			session: storage.scopeOf(workspaceId).session,
			visible,
			workspaceId,
		}),
	);
	const others = readStored(storage).filter(
		(entry) => !(states.has(entry.workspaceId) && isOfSession(storage, entry)),
	);
	writeStored(storage, [...saved, ...others]);
}

/** Forgets the states of Workspaces that are gone, in the window's Session alone. */
export function forgetFileBarVisibility(
	storage: FileRecordStorage | undefined,
	workspaceIds: readonly string[],
): void {
	if (storage === undefined || workspaceIds.length === 0) return;
	const gone = new Set(workspaceIds);
	const stored = readStored(storage);
	const kept = stored.filter(
		(entry) => !(gone.has(entry.workspaceId) && isOfSession(storage, entry)),
	);
	if (kept.length < stored.length) writeStored(storage, kept);
}
