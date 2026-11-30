import { z } from 'zod';

import {
	FILE_RECORD_WORKSPACE_SHAPE,
	fileRecordWorkspace,
	isFileRecordOf,
	type FileRecordStorage,
} from '../../file-session';
import {
	DEFAULT_SCM_SECTIONS_STATE,
	DEFAULT_SCM_VIEW_STATE,
	SCM_VIEW_MODES,
	SCM_VIEW_SORT_KEYS,
	type ScmSectionsState,
	type ScmViewState,
} from './scm-view-state';

const SOURCE_CONTROL_VIEW_STATE_STORAGE_KEY = 'orchbee:source-control:view-state:v1';
/** The Workspaces the record keeps, most recently changed first. */
const MAXIMUM_STORED_WORKSPACES = 50;
/** No column is this tall; a larger stored height is not one the person dragged. */
const MAXIMUM_SECTION_SIZE = 10_000;

const StoredViewStateSchema = z.strictObject({
	sections: z.strictObject({
		changesCollapsed: z.boolean(),
		repositoriesCollapsed: z.boolean(),
		repositoriesSize: z.number().int().min(0).max(MAXIMUM_SECTION_SIZE).nullable(),
	}),
	workspaces: z
		.array(
			z.strictObject({
				...FILE_RECORD_WORKSPACE_SHAPE,
				mode: z.enum(SCM_VIEW_MODES),
				sortKey: z.enum(SCM_VIEW_SORT_KEYS),
			}),
		)
		.max(MAXIMUM_STORED_WORKSPACES),
});

type StoredViewState = z.output<typeof StoredViewStateSchema>;

function readStored(storage: FileRecordStorage): StoredViewState | null {
	try {
		const serializedValue = storage.getItem(SOURCE_CONTROL_VIEW_STATE_STORAGE_KEY);
		if (serializedValue === null) return null;
		const result = StoredViewStateSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : null;
	} catch {
		return null;
	}
}

function writeStored(storage: FileRecordStorage, value: StoredViewState): void {
	const result = StoredViewStateSchema.safeParse(value);
	if (!result.success) return;
	try {
		storage.setItem(SOURCE_CONTROL_VIEW_STATE_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local view memory is best effort and must not block the interface.
	}
}

/** The view mode and sort a Workspace's Changes last committed, or VS Code's defaults. */
export function readSourceControlViewState(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
): ScmViewState {
	if (storage === undefined) return DEFAULT_SCM_VIEW_STATE;
	const stored = readStored(storage)?.workspaces.find((entry) =>
		isFileRecordOf(storage, workspaceId, entry),
	);
	return stored === undefined
		? DEFAULT_SCM_VIEW_STATE
		: { mode: stored.mode, sortKey: stored.sortKey };
}

/** Keeps a Workspace's committed choice first, dropping the least recently changed past the bound. */
export function writeSourceControlViewState(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	state: ScmViewState,
): void {
	if (storage === undefined) return;
	const stored = readStored(storage);
	const others = (stored?.workspaces ?? []).filter(
		(entry) => !isFileRecordOf(storage, workspaceId, entry),
	);
	writeStored(storage, {
		sections: stored?.sections ?? DEFAULT_SCM_SECTIONS_STATE,
		workspaces: [{ ...fileRecordWorkspace(storage, workspaceId), ...state }, ...others].slice(
			0,
			MAXIMUM_STORED_WORKSPACES,
		),
	});
}

/** The sections' collapsed states and the Repositories height, which every Workspace shares. */
export function readSourceControlSections(
	storage: FileRecordStorage | undefined,
): ScmSectionsState {
	if (storage === undefined) return DEFAULT_SCM_SECTIONS_STATE;
	return readStored(storage)?.sections ?? DEFAULT_SCM_SECTIONS_STATE;
}

export function writeSourceControlSections(
	storage: FileRecordStorage | undefined,
	sections: ScmSectionsState,
): void {
	if (storage === undefined) return;
	writeStored(storage, { sections, workspaces: readStored(storage)?.workspaces ?? [] });
}
