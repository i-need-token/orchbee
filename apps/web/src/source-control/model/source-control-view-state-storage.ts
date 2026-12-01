import { z } from 'zod';

import {
	FILE_RECORD_WORKSPACE_SHAPE,
	fileRecordWorkspace,
	isFileRecordOf,
	type FileRecordStorage,
} from '../../file-session';
import {
	DEFAULT_SCM_GRAPH_VIEW_STATE,
	DEFAULT_SCM_SECTIONS_STATE,
	DEFAULT_SCM_VIEW_STATE,
	SCM_VIEW_MODES,
	SCM_VIEW_SORT_KEYS,
	type ScmGraphViewState,
	type ScmSectionsState,
	type ScmViewState,
} from './scm-view-state';

const SOURCE_CONTROL_VIEW_STATE_STORAGE_KEY = 'orchbee:source-control:view-state:v1';
/** The Workspaces the record keeps, most recently changed first. */
const MAXIMUM_STORED_WORKSPACES = 50;
/** The repositories of one Workspace whose graph shows references the person chose, and how many. */
const MAXIMUM_STORED_FILTERS = 50;
const MAXIMUM_STORED_REFERENCES = 1000;
/** The repositories of one Workspace that the person closed. */
const MAXIMUM_STORED_CLOSED = 50;
/** No column is this tall; a larger stored height is not one the person dragged. */
const MAXIMUM_SECTION_SIZE = 10_000;

const SectionSizeSchema = z.number().int().min(0).max(MAXIMUM_SECTION_SIZE).nullable();

const StoredGraphSchema = z.strictObject({
	filters: z
		.array(
			z.strictObject({
				references: z.union([
					z.literal('all'),
					z.array(z.string().min(1)).min(1).max(MAXIMUM_STORED_REFERENCES),
				]),
				repository: z.string().min(1),
			}),
		)
		.max(MAXIMUM_STORED_FILTERS),
	mode: z.enum(SCM_VIEW_MODES),
});

const StoredViewStateSchema = z.strictObject({
	sections: z.strictObject({
		changesCollapsed: z.boolean(),
		graphCollapsed: z.boolean().default(DEFAULT_SCM_SECTIONS_STATE.graphCollapsed),
		graphSize: SectionSizeSchema.default(DEFAULT_SCM_SECTIONS_STATE.graphSize),
		repositoriesCollapsed: z.boolean(),
		repositoriesSize: SectionSizeSchema,
	}),
	workspaces: z
		.array(
			z.strictObject({
				...FILE_RECORD_WORKSPACE_SHAPE,
				closed: z.array(z.string().min(1)).max(MAXIMUM_STORED_CLOSED).optional(),
				graph: StoredGraphSchema.optional(),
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

/** What a record keeps of one Workspace. */
type StoredWorkspace = StoredViewState['workspaces'][number];

/** Keeps a Workspace's change first, dropping the least recently changed past the bound. */
function changeStored(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	change: Partial<Pick<StoredWorkspace, 'closed' | 'graph' | 'mode' | 'sortKey'>>,
): void {
	if (storage === undefined) return;
	const stored = readStored(storage);
	const workspaces = stored?.workspaces ?? [];
	const known = workspaces.find((entry) => isFileRecordOf(storage, workspaceId, entry));
	const changed = {
		...(known ?? { ...fileRecordWorkspace(storage, workspaceId), ...DEFAULT_SCM_VIEW_STATE }),
		...change,
	};
	writeStored(storage, {
		sections: stored?.sections ?? DEFAULT_SCM_SECTIONS_STATE,
		workspaces: [changed, ...workspaces.filter((entry) => entry !== known)].slice(
			0,
			MAXIMUM_STORED_WORKSPACES,
		),
	});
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

/** Keeps the view mode and sort a Workspace's Changes committed. */
export function writeSourceControlViewState(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	{ mode, sortKey }: ScmViewState,
): void {
	changeStored(storage, workspaceId, { mode, sortKey });
}

/** The repositories closed in a Workspace, in closing order. */
export function readSourceControlClosed(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
): readonly string[] {
	if (storage === undefined) return [];
	const stored = readStored(storage)?.workspaces.find((entry) =>
		isFileRecordOf(storage, workspaceId, entry),
	);
	return stored?.closed ?? [];
}

/** Keeps which repositories are closed in a Workspace, the last closed of more than it keeps. */
export function writeSourceControlClosed(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	closed: readonly string[],
): void {
	changeStored(storage, workspaceId, { closed: closed.slice(-MAXIMUM_STORED_CLOSED) });
}

/** What a Workspace's Graph last showed, or VS Code's defaults. */
export function readSourceControlGraphState(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
): ScmGraphViewState {
	if (storage === undefined) return DEFAULT_SCM_GRAPH_VIEW_STATE;
	const stored = readStored(storage)?.workspaces.find((entry) =>
		isFileRecordOf(storage, workspaceId, entry),
	);
	return stored?.graph ?? DEFAULT_SCM_GRAPH_VIEW_STATE;
}

/** Keeps what a Workspace's Graph shows. */
export function writeSourceControlGraphState(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	{ filters, mode }: ScmGraphViewState,
): void {
	const graph = {
		filters: filters.slice(0, MAXIMUM_STORED_FILTERS).map(({ references, repository }) => ({
			references:
				references === 'all' ? references : references.slice(0, MAXIMUM_STORED_REFERENCES),
			repository,
		})),
		mode,
	};
	changeStored(storage, workspaceId, { graph });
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
