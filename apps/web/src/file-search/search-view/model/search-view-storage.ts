import { z } from 'zod';

import {
	FILE_RECORD_WORKSPACE_SHAPE,
	fileRecordWorkspace,
	isFileRecordOf,
	isFileRecordOfWorkspace,
	type FileRecordStorage,
} from '../../../file-session';
import { SEARCH_BOX_HISTORY_LIMIT, type SearchBoxTexts } from '../../model';
import type { SearchViewBoxes } from './search-view-boxes';

/**
 * What each Workspace's Search view boxes hold and held before and how it lays out its results, kept on
 * this device as VS Code keeps its Search view's state and histories with the workspace; losing the
 * record only empties the boxes and lists the results.
 * It holds what the person typed into them, never what a search found, within the bounds below.
 */
const SEARCH_VIEW_STORAGE_KEY = 'orchbee:file-search:search-view:v1';
/** The Workspaces the record keeps, most recently changed first. */
const MAXIMUM_STORED_WORKSPACES = 50;
/** Longer than what people search for, so a text past it is not saved. */
const MAXIMUM_TEXT_LENGTH = 4096;
/**
 * The serialized record's length at most, a small share of the storage every record of the origin
 * shares: past it the least recently changed Workspaces go, then the saved one's oldest texts.
 */
const MAXIMUM_RECORD_LENGTH = 500_000;

const StoredTextSchema = z.string().max(MAXIMUM_TEXT_LENGTH);
const StoredTextsSchema = z.array(StoredTextSchema.min(1)).max(SEARCH_BOX_HISTORY_LIMIT);

const StoredSearchViewsSchema = z.strictObject({
	workspaces: z
		.array(
			z.strictObject({
				...FILE_RECORD_WORKSPACE_SHAPE,
				detailsShown: z.boolean(),
				input: z.strictObject({
					caseSensitive: z.boolean(),
					excludes: StoredTextSchema,
					includes: StoredTextSchema,
					only: z.literal('open-editors').nullable().default(null),
					pattern: StoredTextSchema,
					regex: z.boolean(),
					useExcludeSettings: z.boolean(),
					wholeWord: z.boolean(),
				}),
				layout: z.enum(['list', 'tree']).default('list'),
				replace: z.strictObject({
					pattern: StoredTextSchema,
					preserveCase: z.boolean(),
					shown: z.boolean(),
				}),
				texts: z.strictObject({
					excludes: StoredTextsSchema,
					includes: StoredTextsSchema,
					pattern: StoredTextsSchema,
					replace: StoredTextsSchema,
				}),
			}),
		)
		.max(MAXIMUM_STORED_WORKSPACES),
});

type StoredWorkspace = z.output<typeof StoredSearchViewsSchema>['workspaces'][number];

/** What this device keeps of one Workspace's Search view. */
interface StoredSearchView {
	readonly boxes: SearchViewBoxes;
	/** What the boxes held before. */
	readonly texts: SearchBoxTexts;
}

const RECORD_FRAME_LENGTH = JSON.stringify({ workspaces: [] }).length;

function readStored(storage: FileRecordStorage): readonly StoredWorkspace[] {
	try {
		const serializedValue = storage.getItem(SEARCH_VIEW_STORAGE_KEY);
		if (serializedValue === null) return [];
		const result = StoredSearchViewsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.workspaces : [];
	} catch {
		return [];
	}
}

function writeStored(storage: FileRecordStorage, workspaces: readonly StoredWorkspace[]): void {
	const result = StoredSearchViewsSchema.safeParse({ workspaces });
	if (!result.success) return;
	try {
		storage.setItem(SEARCH_VIEW_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local view memory is best effort and must not block the interface.
	}
}

/** The Workspace being saved, giving up the older half of its texts while it alone is too long. */
function fitted(workspace: StoredWorkspace): StoredWorkspace {
	let { texts } = workspace;
	const newer = (held: readonly string[]): string[] => held.slice(Math.ceil(held.length / 2));
	const lengthOf = (): number =>
		RECORD_FRAME_LENGTH + JSON.stringify({ ...workspace, texts }).length;
	while (lengthOf() > MAXIMUM_RECORD_LENGTH) {
		if (Object.values(texts).every((held) => held.length === 0)) break;
		texts = {
			excludes: newer(texts.excludes),
			includes: newer(texts.includes),
			pattern: newer(texts.pattern),
			replace: newer(texts.replace),
		};
	}
	return { ...workspace, texts };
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

/** A Workspace's Search view as this device last saved it; null where it saved none. */
export function readSearchView(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
): StoredSearchView | null {
	if (storage === undefined) return null;
	const stored = readStored(storage).find((entry) => isFileRecordOf(storage, workspaceId, entry));
	if (stored === undefined) return null;
	const { detailsShown, input, layout, replace, texts } = stored;
	// VS Code's view opens with its details shown wherever they say something.
	const says = input.excludes !== '' || input.includes !== '' || !input.useExcludeSettings;
	return { boxes: { detailsShown: detailsShown || says, input, layout, replace }, texts };
}

/**
 * Saves a Workspace's Search view as the most recently changed, within the record's bounds. VS Code
 * saves the replace box's text only while the box shows.
 */
export function writeSearchView(
	storage: FileRecordStorage | undefined,
	workspaceId: string,
	{ boxes: { detailsShown, input, layout, replace }, texts }: StoredSearchView,
): void {
	if (storage === undefined) return;
	const others = readStored(storage).filter(
		(entry) => !isFileRecordOf(storage, workspaceId, entry),
	);
	const kept = (text: string): string => (text.length > MAXIMUM_TEXT_LENGTH ? '' : text);
	const held = (box: readonly string[]): string[] =>
		box.filter((text) => text.length <= MAXIMUM_TEXT_LENGTH);
	const saved: StoredWorkspace = {
		...fileRecordWorkspace(storage, workspaceId),
		detailsShown,
		input: {
			caseSensitive: input.caseSensitive,
			excludes: kept(input.excludes.trim()),
			includes: kept(input.includes.trim()),
			// VS Code keeps Search only in Open Editors alone.
			only: input.only === 'open-editors' ? input.only : null,
			pattern: kept(input.pattern),
			regex: input.regex,
			useExcludeSettings: input.useExcludeSettings,
			wholeWord: input.wholeWord,
		},
		layout,
		replace: {
			pattern: replace.shown ? kept(replace.pattern) : '',
			preserveCase: replace.preserveCase,
			shown: replace.shown,
		},
		texts: {
			excludes: held(texts.excludes),
			includes: held(texts.includes),
			pattern: held(texts.pattern),
			replace: held(texts.replace),
		},
	};
	writeStored(storage, withinLength(saved, others));
}

/** Drops what the record keeps of Workspaces that no longer exist. */
export function forgetSearchViews(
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
