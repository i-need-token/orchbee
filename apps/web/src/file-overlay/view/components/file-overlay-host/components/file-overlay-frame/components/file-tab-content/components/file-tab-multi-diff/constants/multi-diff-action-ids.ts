/** The Actions of a shown multi-diff. */
export const MULTI_DIFF_ACTION_IDS = {
	applyStash: 'file-overlay.stash.apply',
	arrangeFiles: 'file-overlay.multi-diff.arrange-files',
	collapseAll: 'file-overlay.multi-diff.collapse-all',
	dropStash: 'file-overlay.stash.drop',
	expandAll: 'file-overlay.multi-diff.expand-all',
	focusFiles: 'file-overlay.multi-diff.focus-files',
	resizeAll: 'file-overlay.multi-diff.resize-all',
	stageFile: 'file-overlay.multi-diff.stage-file',
	toggleFiles: 'file-overlay.multi-diff.toggle-files',
	unstageFile: 'file-overlay.multi-diff.unstage-file',
} as const;
