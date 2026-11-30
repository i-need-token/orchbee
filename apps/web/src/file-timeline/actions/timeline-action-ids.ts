/** The section's Actions, which it registers in its own scope while it shows a Workspace. */
export const TIMELINE_ACTION_IDS = {
	deleteEntries: 'file-timeline.local-history.delete',
	pin: 'file-timeline.timeline.pin',
	pinWorkspace: 'file-timeline.workspace.pin',
	refresh: 'file-timeline.timeline.refresh',
	rename: 'file-timeline.item.rename',
	revealEntry: 'file-timeline.local-history.reveal',
	selectForCompare: 'file-timeline.local-history.select-for-compare',
	toggleSource: 'file-timeline.source.toggle',
	unpin: 'file-timeline.timeline.unpin',
} as const;
