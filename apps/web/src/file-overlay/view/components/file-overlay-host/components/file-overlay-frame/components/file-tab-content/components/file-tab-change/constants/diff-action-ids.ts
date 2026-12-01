/** The shown diff's Actions that no shortcut of the Workbench runs. */
export const DIFF_ACTION_IDS = {
	collapseUnchanged: 'file-overlay.diff.collapse-all-unchanged-regions',
	goToNextDifference: 'file-overlay.diff.go-to-next-difference',
	goToPreviousDifference: 'file-overlay.diff.go-to-previous-difference',
	revert: 'file-overlay.diff.revert',
	showUnchanged: 'file-overlay.diff.show-all-unchanged-regions',
	swapSides: 'file-overlay.diff.swap-sides',
	switchSide: 'file-overlay.diff.switch-side',
	toggleInlineView: 'file-overlay.diff.toggle-inline-view',
	toggleMoves: 'file-overlay.diff.toggle-moved-code-blocks',
	toggleUnchanged: 'file-overlay.diff.toggle-unchanged-regions',
	toggleWhitespace: 'file-overlay.diff.toggle-whitespace',
} as const;
