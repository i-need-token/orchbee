import { z } from 'zod';

import {
	FILE_RECORD_WORKSPACE_SHAPE,
	fileRecordWorkspace,
	isFileRecordOf,
	isFileRecordOfWorkspace,
	type FileRecordStorage,
} from '../../file-session';
import {
	restoreFileOverlay,
	snapshotFileOverlay,
	type FileOverlaySnapshot,
	type FileOverlayState,
} from './file-overlay-state';
import { encodeFileContentEditor } from './file-content-editor';
import { FILE_TAB_RESTORABLE_INPUT_SCHEMAS } from './file-tab-input-schemas';
import { isFileTabInRow, type FileTab } from './file-tabs';

/**
 * Each Workspace's overlay, kept on this device so that its tabs come back in the next run with their
 * states and its tier. It holds file paths, the editors chosen for files, the versions and groups of
 * changes, their titles, what search editors search for and tab states, never file content, within the
 * bounds below; losing it only starts the overlays closed.
 */
const FILE_OVERLAY_TABS_STORAGE_KEY = 'orchbee:file-overlay:tabs:v1';
/**
 * Where Panels show the Workspace's files, the views its overlay keeps of its own, as a search too
 * long for a file content to name, under the same bounds. The tabs Panels show come back from the
 * Session and stay out, as the views no later run can show again stay out of either record.
 */
const FILE_OVERLAY_OWN_VIEWS_STORAGE_KEY = 'orchbee:file-overlay:own-views:v1';

/** Which record keeps a Workspace's overlay: the overlay's own, or its own views where Panels show files. */
type FileOverlayRecord = 'overlay' | 'own-views';

const RECORD_KEYS = {
	overlay: FILE_OVERLAY_TABS_STORAGE_KEY,
	'own-views': FILE_OVERLAY_OWN_VIEWS_STORAGE_KEY,
} as const satisfies Record<FileOverlayRecord, string>;
/** The Workspaces the record keeps, most recently changed first. */
const MAXIMUM_STORED_WORKSPACES = 50;
/** The tabs it keeps of one Workspace: the most recently active, in row order. */
const MAXIMUM_STORED_TABS = 200;
/**
 * The serialized record's length at most, a small share of the storage every record of the origin
 * shares: past it the least recently changed Workspaces go.
 */
const MAXIMUM_RECORD_LENGTH = 500_000;

/**
 * The machine of a tab's files where that is not its Workspace's, and the terminal whose files it
 * shows, by its Presentation; each absent for its Workspace's own.
 */
const StoredPlace = {
	machine: z
		.string()
		.regex(/^(?:local|[0-9a-f]{32})$/u)
		.optional(),
	terminal: z
		.string()
		.regex(/^[0-9a-f]{32}$/u)
		.optional(),
};

const [
	StoredFileSchema,
	StoredChangeSchema,
	StoredCommitDiffSchema,
	StoredMarkdownPreviewSchema,
	StoredMultiDiffSchema,
	StoredSearchEditorSchema,
	StoredSearchFileSchema,
	StoredStashDiffSchema,
] = FILE_TAB_RESTORABLE_INPUT_SCHEMAS;

const StoredTabSchema = z.discriminatedUnion('kind', [
	StoredFileSchema.extend({
		editor: z.enum(['markdown-preview', 'text-editor']).optional(),
		...StoredPlace,
	}),
	StoredChangeSchema.extend(StoredPlace),
	StoredCommitDiffSchema.extend(StoredPlace),
	StoredMarkdownPreviewSchema.extend(StoredPlace),
	StoredMultiDiffSchema.extend(StoredPlace),
	StoredSearchEditorSchema.extend(StoredPlace),
	StoredSearchFileSchema.extend(StoredPlace),
	StoredStashDiffSchema.extend(StoredPlace),
]);

const StoredWorkspaceSchema = z.strictObject({
	...FILE_RECORD_WORKSPACE_SHAPE,
	activeIndex: z
		.number()
		.int()
		.min(0)
		.max(MAXIMUM_STORED_TABS - 1),
	mode: z.enum(['open', 'pip']),
	previewIndex: z
		.number()
		.int()
		.min(0)
		.max(MAXIMUM_STORED_TABS - 1)
		.nullable(),
	/**
	 * What releases whose overlay widened over the Sidebar restored to. They read the record too, so
	 * this one keeps writing default here, and it reads their left-expand tier as default.
	 */
	restoreTier: z.enum(['default', 'left-expand']),
	stickyCount: z.number().int().min(0).max(MAXIMUM_STORED_TABS),
	/** The row, left to right. */
	tabs: z.array(StoredTabSchema).min(1).max(MAXIMUM_STORED_TABS),
	tier: z.enum(['default', 'full', 'left-expand']),
});

const StoredTabsSchema = z.strictObject({
	workspaces: z.array(StoredWorkspaceSchema).max(MAXIMUM_STORED_WORKSPACES),
});

type StoredTab = z.output<typeof StoredTabSchema>;
type StoredTabs = z.output<typeof StoredTabsSchema>;
type StoredWorkspace = z.output<typeof StoredWorkspaceSchema>;

const RECORD_FRAME_LENGTH = JSON.stringify({ workspaces: [] }).length;

function readStored(storage: FileRecordStorage, record: FileOverlayRecord): StoredTabs | null {
	try {
		const serializedValue = storage.getItem(RECORD_KEYS[record]);
		if (serializedValue === null) return null;
		const result = StoredTabsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : null;
	} catch {
		return null;
	}
}

function writeStored(
	storage: FileRecordStorage,
	record: FileOverlayRecord,
	workspaces: readonly StoredWorkspace[],
): void {
	const result = StoredTabsSchema.safeParse({ workspaces });
	if (!result.success) return;
	try {
		storage.setItem(RECORD_KEYS[record], JSON.stringify(result.data));
	} catch {
		// Device-local layout memory is best effort and must not block the interface.
	}
}

function tabSnapshotOf(stored: StoredTab): FileOverlaySnapshot['tabs']['tabs'][number] {
	if (stored.kind !== 'file') {
		const { machine, terminal, ...input } = stored;
		return { input, machine, terminal };
	}
	const { editor, machine, terminal, ...input } = stored;
	return { editor, input, machine, terminal };
}

function snapshotOf(stored: StoredWorkspace): FileOverlaySnapshot {
	return {
		kind: stored.mode,
		tabs: {
			activeIndex: stored.activeIndex,
			previewIndex: stored.previewIndex,
			stickyCount: stored.stickyCount,
			tabs: stored.tabs.map(tabSnapshotOf),
		},
		tier: stored.tier === 'full' ? 'full' : 'default',
	};
}

/** The overlay with only the tabs `keeps` holds, as a record keeps it. */
function withTabs(state: FileOverlayState, keeps: (tab: FileTab) => boolean): FileOverlayState {
	return { ...state, tabs: { ...state.tabs, tabs: state.tabs.tabs.filter(keeps) } };
}

/** The overlay with its own row's tabs alone: without those Panels show and those docked rows hold. */
function ownViews(state: FileOverlayState): FileOverlayState {
	return withTabs(state, isFileTabInRow);
}

/** Whether a Panel's file content can show the tab's view. */
function panelsShow(tab: FileTab): boolean {
	return encodeFileContentEditor(tab.input) !== null;
}

/** A Workspace's entry for its overlay, or null when the overlay is closed or the record cannot hold it. */
function entryOf(
	storage: FileRecordStorage,
	record: FileOverlayRecord,
	workspaceId: string,
	state: FileOverlayState,
): StoredWorkspace | null {
	const snapshot = snapshotFileOverlay(
		record === 'own-views' ? ownViews(state) : state,
		MAXIMUM_STORED_TABS,
	);
	if (snapshot === null) return null;
	const result = StoredWorkspaceSchema.safeParse({
		...fileRecordWorkspace(storage, workspaceId),
		activeIndex: snapshot.tabs.activeIndex,
		mode: snapshot.kind,
		previewIndex: snapshot.tabs.previewIndex,
		restoreTier: 'default',
		stickyCount: snapshot.tabs.stickyCount,
		tabs: snapshot.tabs.tabs.map(({ editor, input, machine, terminal }) =>
			input.kind === 'file'
				? { ...input, editor, machine, terminal }
				: { ...input, machine, terminal },
		),
		tier: snapshot.tier,
	});
	return result.success ? result.data : null;
}

/** The saved Workspace first, unless it alone is too long, then the others while the record fits. */
function withinLength(
	saved: StoredWorkspace,
	others: readonly StoredWorkspace[],
): StoredWorkspace[] {
	const fits = RECORD_FRAME_LENGTH + JSON.stringify(saved).length <= MAXIMUM_RECORD_LENGTH;
	const kept: StoredWorkspace[] = [];
	let length = RECORD_FRAME_LENGTH;
	for (const workspace of fits ? [saved, ...others] : others) {
		if (kept.length === MAXIMUM_STORED_WORKSPACES) break;
		length += JSON.stringify(workspace).length + (kept.length === 0 ? 0 : 1);
		if (length > MAXIMUM_RECORD_LENGTH) break;
		kept.push(workspace);
	}
	return kept;
}

/**
 * The overlay a Workspace had when this device last kept it in `record`; null, when there is none it
 * can trust, starts it closed.
 */
export function readFileOverlayTabs(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	record: FileOverlayRecord = 'overlay',
): FileOverlayState | null {
	if (storage === undefined) return null;
	const stored = readStored(storage, record)?.workspaces.find((entry) =>
		isFileRecordOf(storage, workspaceId, entry),
	);
	return stored === undefined ? null : restoreFileOverlay(snapshotOf(stored));
}

/**
 * Keeps a Workspace's overlay in `record` after a change from `previous` as the most recently
 * changed; a change to nothing the record holds, as a tab gaining unsaved edits, writes nothing, and
 * a closed overlay leaves the record.
 */
export function writeFileOverlayTabs(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	state: FileOverlayState,
	previous: FileOverlayState,
	record: FileOverlayRecord = 'overlay',
): void {
	if (storage === undefined) return;
	const entry = entryOf(storage, record, workspaceId, state);
	if (JSON.stringify(entry) === JSON.stringify(entryOf(storage, record, workspaceId, previous))) {
		return;
	}
	const others = (readStored(storage, record)?.workspaces ?? []).filter(
		(other) => !isFileRecordOf(storage, workspaceId, other),
	);
	writeStored(storage, record, entry === null ? others : withinLength(entry, others));
}

/**
 * Takes a Workspace's overlay out of the record, as its tabs move elsewhere: its tabs, with how to
 * put the overlay back where they could not move; null where the record keeps none it can trust.
 */
export function takeFileOverlayTabs(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
): { readonly putBack: () => void; readonly tabs: FileOverlayState['tabs'] } | null {
	if (storage === undefined) return null;
	const stored = readStored(storage, 'overlay');
	const entry = stored?.workspaces.find((each) => isFileRecordOf(storage, workspaceId, each));
	if (stored === null || entry === undefined) return null;
	writeStored(
		storage,
		'overlay',
		stored.workspaces.filter((each) => each !== entry),
	);
	const state = restoreFileOverlay(snapshotOf(entry));
	if (state === null) return null;
	const putBack = (): void => {
		const others = (readStored(storage, 'overlay')?.workspaces ?? []).filter(
			(other) => !isFileRecordOf(storage, workspaceId, other),
		);
		writeStored(storage, 'overlay', withinLength(entry, others));
	};
	return { putBack, tabs: state.tabs };
}

/**
 * Moves the views of a Workspace's overlay in the record from before Panels that no Panel can show,
 * as a search whose text is longer than a content holds, into its own views, after those kept there
 * already, so they come back where the overlay shows them; the rest stay for their move into Panels,
 * and a Workspace left with none leaves that record.
 */
export function keepFileOverlayOwnViews(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
): void {
	if (storage === undefined) return;
	const stored = readStored(storage, 'overlay');
	const entry = stored?.workspaces.find((each) => isFileRecordOf(storage, workspaceId, each));
	if (stored === null || entry === undefined) return;
	const state = restoreFileOverlay(snapshotOf(entry));
	if (state === null || state.tabs.tabs.every(panelsShow)) return;
	const kept = readFileOverlayTabs(storage, workspaceId, 'own-views');
	const added = state.tabs.tabs.filter(
		(tab) => !panelsShow(tab) && kept?.tabs.tabs.some(({ id }) => id === tab.id) !== true,
	);
	const views =
		kept === null
			? withTabs(state, (tab) => !panelsShow(tab))
			: {
					...kept,
					tabs: {
						...kept.tabs,
						recent: [...kept.tabs.recent, ...added.map(({ id }) => id)],
						tabs: [...kept.tabs.tabs, ...added],
					},
				};
	const viewsEntry = entryOf(storage, 'own-views', workspaceId, views);
	const otherViews = (readStored(storage, 'own-views')?.workspaces ?? []).filter(
		(other) => !isFileRecordOf(storage, workspaceId, other),
	);
	writeStored(
		storage,
		'own-views',
		viewsEntry === null ? otherViews : withinLength(viewsEntry, otherViews),
	);
	const rest = entryOf(storage, 'overlay', workspaceId, withTabs(state, panelsShow));
	const others = stored.workspaces.filter((each) => each !== entry);
	writeStored(storage, 'overlay', rest === null ? others : withinLength(rest, others));
}

/** Drops what either record keeps of Workspaces that no longer exist. */
export function forgetFileOverlayTabs(
	storage: FileRecordStorage | undefined,
	workspaceIds: readonly string[],
): void {
	if (storage === undefined || workspaceIds.length === 0) return;
	for (const record of ['overlay', 'own-views'] as const) {
		const stored = readStored(storage, record);
		if (stored === null) continue;
		const kept = stored.workspaces.filter(
			(entry) =>
				!workspaceIds.some((workspaceId) => isFileRecordOfWorkspace(storage, workspaceId, entry)),
		);
		if (kept.length < stored.workspaces.length) writeStored(storage, record, kept);
	}
}
