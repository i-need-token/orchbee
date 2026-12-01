import { z } from 'zod';

import { DEFAULT_FILE_OVERLAY_DIFF_VIEW, type FileOverlayDiffView } from './file-overlay-diff-view';

const FILE_OVERLAY_DIFF_VIEW_STORAGE_KEY = 'orchbee:file-overlay:diff-view:v1';
/** Wider than any window, so no width this device kept. */
const MAXIMUM_FILE_LIST_WIDTH = 100_000;
const StoredFileOverlayDiffViewSchema = z.strictObject({
	fileList: z.strictObject({
		hidden: z.boolean(),
		position: z.enum(['left', 'right']),
		viewMode: z.enum(['list', 'tree']),
		width: z.number().int().min(0).max(MAXIMUM_FILE_LIST_WIDTH),
	}),
	hideUnchangedRegions: z.boolean(),
	ignoreTrimWhitespace: z.boolean(),
	renderSideBySide: z.boolean(),
	showMoves: z.boolean(),
	syncSplitView: z.boolean(),
	useInlineViewWhenSpaceIsLimited: z.boolean(),
});

export type FileOverlayDiffViewStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * How diffs last showed on this device, the same for every Workspace; VS Code's defaults when there
 * is no record it can trust.
 */
export function readFileOverlayDiffView(
	storage: FileOverlayDiffViewStorage | undefined,
): FileOverlayDiffView {
	if (storage === undefined) return DEFAULT_FILE_OVERLAY_DIFF_VIEW;

	try {
		const serializedValue = storage.getItem(FILE_OVERLAY_DIFF_VIEW_STORAGE_KEY);
		if (serializedValue === null) return DEFAULT_FILE_OVERLAY_DIFF_VIEW;
		const result = StoredFileOverlayDiffViewSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : DEFAULT_FILE_OVERLAY_DIFF_VIEW;
	} catch {
		return DEFAULT_FILE_OVERLAY_DIFF_VIEW;
	}
}

/** Keeps how diffs show; a view the record cannot hold keeps the stored one. */
export function writeFileOverlayDiffView(
	storage: FileOverlayDiffViewStorage | undefined,
	view: FileOverlayDiffView,
): void {
	if (storage === undefined) return;
	const result = StoredFileOverlayDiffViewSchema.safeParse(view);
	if (!result.success) return;

	try {
		storage.setItem(FILE_OVERLAY_DIFF_VIEW_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
