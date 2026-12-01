/** Where a multi-diff's file list shows, and what it shows of its files. */
export interface FileOverlayDiffFileList {
	readonly hidden: boolean;
	readonly position: 'left' | 'right';
	readonly viewMode: 'list' | 'tree';
	/** Its width in CSS pixels, as a drag of its edge last left it. */
	readonly width: number;
}

/**
 * How the overlay's diffs show. VS Code keeps it in the settings and the profile its menus change;
 * here it is this device's memory of them, the same for every diff of every Workspace.
 */
export interface FileOverlayDiffView {
	readonly fileList: FileOverlayDiffFileList;
	/** Whether a diff folds the unchanged lines between its changes; a list's diffs fold theirs always. */
	readonly hideUnchangedRegions: boolean;
	/** Whether the space lines start and end with does not count. */
	readonly ignoreTrimWhitespace: boolean;
	/** Whether a diff shows its sides beside each other, and not inline. */
	readonly renderSideBySide: boolean;
	/** Whether sides that show beside each other say which code moved. */
	readonly showMoves: boolean;
	/** Whether a drag of one file's divider moves every file's, VS Code's Resize All Diffs Together. */
	readonly syncSplitView: boolean;
	/** Whether a diff too narrow for its sides beside each other shows them inline. */
	readonly useInlineViewWhenSpaceIsLimited: boolean;
}

/** VS Code's defaults. */
export const DEFAULT_FILE_OVERLAY_DIFF_VIEW: FileOverlayDiffView = {
	fileList: { hidden: false, position: 'right', viewMode: 'list', width: 260 },
	hideUnchangedRegions: false,
	ignoreTrimWhitespace: true,
	renderSideBySide: true,
	showMoves: false,
	syncSplitView: true,
	useInlineViewWhenSpaceIsLimited: true,
};
