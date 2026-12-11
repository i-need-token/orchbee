import { z } from 'zod';

import { FILE_GIT_REF } from '../file-tab-inputs';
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

/**
 * Each Workspace's overlay, kept on this device so that its tabs come back in the next run with their
 * states and its tier. It holds file paths, the editors chosen for files, the versions and groups of
 * changes, their titles, what search editors search for and tab states, never file content, within the
 * bounds below; losing it only starts the overlays closed.
 */
const FILE_OVERLAY_TABS_STORAGE_KEY = 'orchbee:file-overlay:tabs:v1';
/** The Workspaces the record keeps, most recently changed first. */
const MAXIMUM_STORED_WORKSPACES = 50;
/** The tabs it keeps of one Workspace: the most recently active, in row order. */
const MAXIMUM_STORED_TABS = 200;
/** The longest path the backend sends. */
const MAXIMUM_PATH_LENGTH = 4096;
/** Lowercasing, which makes a comparison key where case is ignored, can lengthen a path. */
const MAXIMUM_KEY_LENGTH = 2 * MAXIMUM_PATH_LENGTH;
/** A change's title names its files, or a repository, with a few words. */
const MAXIMUM_TITLE_LENGTH = MAXIMUM_PATH_LENGTH;
/** A search editor's boxes hold what one person typed or selected. */
const MAXIMUM_SEARCH_TEXT_LENGTH = 10_000;
/**
 * The serialized record's length at most, a small share of the storage every record of the origin
 * shares: past it the least recently changed Workspaces go.
 */
const MAXIMUM_RECORD_LENGTH = 500_000;

const StoredPathSchema = z.string().min(1).max(MAXIMUM_PATH_LENGTH);

/** A file by its path and its comparison key. */
const StoredResourceSchema = z.strictObject({
	key: z.string().min(1).max(MAXIMUM_KEY_LENGTH),
	path: StoredPathSchema,
});

const StoredFileSchema = z.strictObject({
	kind: z.literal('file'),
	resource: StoredResourceSchema,
});

const StoredGitRefSchema = z.string().regex(FILE_GIT_REF);

const StoredSideSchema = z.discriminatedUnion('kind', [
	StoredFileSchema,
	z.strictObject({
		kind: z.literal('empty'),
		resource: StoredResourceSchema,
	}),
	z.strictObject({
		kind: z.literal('git'),
		ref: StoredGitRefSchema,
		repository: StoredPathSchema,
		resource: StoredResourceSchema,
	}),
	z.strictObject({
		entry: z.string().regex(/^[0-9a-f]{32}$/u),
		kind: z.literal('history'),
		resource: StoredResourceSchema,
	}),
]);

const StoredSearchTextSchema = z.string().max(MAXIMUM_SEARCH_TEXT_LENGTH);

const StoredSearchSchema = z.strictObject({
	caseSensitive: z.boolean(),
	contextLines: z.number().int().min(0),
	excludes: StoredSearchTextSchema,
	includes: StoredSearchTextSchema,
	only: z.literal('open-editors').nullable().default(null),
	pattern: StoredSearchTextSchema,
	regex: z.boolean(),
	showDetails: z.boolean(),
	useExcludeSettings: z.boolean(),
	wholeWord: z.boolean(),
});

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

const StoredTabSchema = z.discriminatedUnion('kind', [
	StoredFileSchema.extend({
		editor: z.enum(['markdown-preview', 'text-editor']).optional(),
		...StoredPlace,
	}),
	z.strictObject({
		kind: z.literal('change'),
		left: StoredSideSchema.nullable(),
		right: StoredSideSchema,
		title: z.string().min(1).max(MAXIMUM_TITLE_LENGTH),
		...StoredPlace,
	}),
	z.strictObject({
		commit: StoredGitRefSchema,
		kind: z.literal('commit-diff'),
		parent: StoredGitRefSchema.nullable(),
		repository: StoredPathSchema,
		reveal: z.null(),
		title: z.string().min(1).max(MAXIMUM_TITLE_LENGTH),
		...StoredPlace,
	}),
	z.strictObject({
		kind: z.literal('markdown-preview'),
		locked: z.boolean(),
		resource: StoredResourceSchema,
		...StoredPlace,
	}),
	z.strictObject({
		group: z.enum(['index', 'merge', 'workingTree']),
		kind: z.literal('multi-diff'),
		repository: StoredPathSchema,
		reveal: z.null(),
		title: z.string().min(1).max(MAXIMUM_TITLE_LENGTH),
		...StoredPlace,
	}),
	z.strictObject({
		kind: z.literal('search-editor'),
		number: z.number().int().min(1),
		search: StoredSearchSchema,
		...StoredPlace,
	}),
	z.strictObject({
		kind: z.literal('search-file'),
		resource: StoredResourceSchema,
		...StoredPlace,
	}),
	z.strictObject({
		commit: StoredGitRefSchema,
		kind: z.literal('stash-diff'),
		parent: StoredGitRefSchema,
		repository: StoredPathSchema,
		reveal: z.null(),
		title: z.string().min(1).max(MAXIMUM_TITLE_LENGTH),
		untracked: StoredGitRefSchema.nullable(),
		...StoredPlace,
	}),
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

function readStored(storage: FileRecordStorage): StoredTabs | null {
	try {
		const serializedValue = storage.getItem(FILE_OVERLAY_TABS_STORAGE_KEY);
		if (serializedValue === null) return null;
		const result = StoredTabsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : null;
	} catch {
		return null;
	}
}

function writeStored(storage: FileRecordStorage, workspaces: readonly StoredWorkspace[]): void {
	const result = StoredTabsSchema.safeParse({ workspaces });
	if (!result.success) return;
	try {
		storage.setItem(FILE_OVERLAY_TABS_STORAGE_KEY, JSON.stringify(result.data));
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
		restoreTier: stored.restoreTier,
		tabs: {
			activeIndex: stored.activeIndex,
			previewIndex: stored.previewIndex,
			stickyCount: stored.stickyCount,
			tabs: stored.tabs.map(tabSnapshotOf),
		},
		tier: stored.tier,
	};
}

/** A Workspace's entry for its overlay, or null when the overlay is closed or the record cannot hold it. */
function entryOf(
	storage: FileRecordStorage,
	workspaceId: string,
	state: FileOverlayState,
): StoredWorkspace | null {
	const snapshot = snapshotFileOverlay(state, MAXIMUM_STORED_TABS);
	if (snapshot === null) return null;
	const result = StoredWorkspaceSchema.safeParse({
		...fileRecordWorkspace(storage, workspaceId),
		activeIndex: snapshot.tabs.activeIndex,
		mode: snapshot.kind,
		previewIndex: snapshot.tabs.previewIndex,
		restoreTier: snapshot.restoreTier,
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
 * The overlay a Workspace had when this device last kept it, as a window that offers left-expand or
 * not restores it; null, when there is none it can trust, starts it closed.
 */
export function readFileOverlayTabs(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	leftExpandOffered: boolean,
): FileOverlayState | null {
	if (storage === undefined) return null;
	const stored = readStored(storage)?.workspaces.find((entry) =>
		isFileRecordOf(storage, workspaceId, entry),
	);
	return stored === undefined ? null : restoreFileOverlay(snapshotOf(stored), leftExpandOffered);
}

/**
 * Keeps a Workspace's overlay after a change from `previous` as the most recently changed; a change to
 * nothing the record holds, as a tab gaining unsaved edits, writes nothing, and a closed overlay
 * leaves the record.
 */
export function writeFileOverlayTabs(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	state: FileOverlayState,
	previous: FileOverlayState,
): void {
	if (storage === undefined) return;
	const entry = entryOf(storage, workspaceId, state);
	if (JSON.stringify(entry) === JSON.stringify(entryOf(storage, workspaceId, previous))) return;
	const others = (readStored(storage)?.workspaces ?? []).filter(
		(other) => !isFileRecordOf(storage, workspaceId, other),
	);
	writeStored(storage, entry === null ? others : withinLength(entry, others));
}

/** Drops what the record keeps of Workspaces that no longer exist. */
export function forgetFileOverlayTabs(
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
