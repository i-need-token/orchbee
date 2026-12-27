import { z } from 'zod';

import { FILE_RECORD_WORKSPACE_SHAPE, type FileRecordStorage } from '../../file-session';

/**
 * The repository whose graph each Workspace showed last, kept on this device so that Open Git Graph
 * asks once, not every time, which of several repositories is meant; losing the record only brings
 * that question back. An entry names its Workspace's Session and the machine that has the
 * repository, which for the files of a terminal elsewhere is another than the Workspace's.
 */
const GIT_GRAPH_OPENED_STORAGE_KEY = 'orchbee:git-graph:opened-repositories:v1';
/** The entries the record keeps, most recently shown first; one that falls out is asked for again. */
const MAXIMUM_STORED_ENTRIES = 200;
/** No path is this long; a longer stored one is not a repository's. */
const MAXIMUM_PATH_LENGTH = 4096;

const StoredOpenedSchema = z.strictObject({
	workspaces: z
		.array(
			z.strictObject({
				...FILE_RECORD_WORKSPACE_SHAPE,
				repository: z.string().min(1).max(MAXIMUM_PATH_LENGTH),
			}),
		)
		.max(MAXIMUM_STORED_ENTRIES),
});

type StoredOpened = z.output<typeof StoredOpenedSchema>['workspaces'][number];

/** A Workspace's files on one machine, as the Server names that one. */
interface GitGraphOpenedPlace {
	readonly machine: string;
	readonly workspaceId: string;
}

function readStored(storage: FileRecordStorage): readonly StoredOpened[] {
	try {
		const serializedValue = storage.getItem(GIT_GRAPH_OPENED_STORAGE_KEY);
		if (serializedValue === null) return [];
		const result = StoredOpenedSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.workspaces : [];
	} catch {
		return [];
	}
}

function isOf(
	storage: FileRecordStorage,
	{ machine, workspaceId }: GitGraphOpenedPlace,
	entry: StoredOpened,
): boolean {
	return (
		entry.workspaceId === workspaceId &&
		entry.machine === machine &&
		entry.session === storage.scopeOf(workspaceId).session
	);
}

/** The repository on that machine whose graph the Workspace showed last, by its top folder; null for none. */
export function readOpenedRepository(
	storage: FileRecordStorage | undefined,
	place: GitGraphOpenedPlace,
): string | null {
	if (storage === undefined) return null;
	return readStored(storage).find((entry) => isOf(storage, place, entry))?.repository ?? null;
}

/** Keeps the repository a Workspace's graph shows now; a write the device refuses only asks again later. */
export function writeOpenedRepository(
	storage: FileRecordStorage | undefined,
	place: GitGraphOpenedPlace,
	repository: string,
): void {
	if (storage === undefined) return;
	const stored = readStored(storage);
	if (
		stored[0] !== undefined &&
		isOf(storage, place, stored[0]) &&
		stored[0].repository === repository
	) {
		return;
	}
	const shown = { ...place, repository, session: storage.scopeOf(place.workspaceId).session };
	const others = stored.filter((entry) => !isOf(storage, place, entry));
	const result = StoredOpenedSchema.safeParse({
		workspaces: [shown, ...others].slice(0, MAXIMUM_STORED_ENTRIES),
	});
	if (!result.success) return;
	try {
		storage.setItem(GIT_GRAPH_OPENED_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// What the device remembers of a Workspace is best effort and must not block the interface.
	}
}
