/** VS Code's merge conflict commands, which exist while the overlay shows text with conflicts. */
export const MERGE_CONFLICT_ACTION_IDS = {
	acceptAllBoth: 'file-overlay.merge-conflicts.accept-both',
	acceptAllCurrent: 'file-overlay.merge-conflicts.accept-current',
	acceptAllIncoming: 'file-overlay.merge-conflicts.accept-incoming',
	acceptBoth: 'file-overlay.merge-conflict.accept-both',
	acceptCurrent: 'file-overlay.merge-conflict.accept-current',
	acceptIncoming: 'file-overlay.merge-conflict.accept-incoming',
	acceptSelection: 'file-overlay.merge-conflict.accept-selection',
	compare: 'file-overlay.merge-conflict.compare',
	goToNext: 'file-overlay.merge-conflict.go-to-next',
	goToPrevious: 'file-overlay.merge-conflict.go-to-previous',
} as const;
