/** What the graph's title and its commits offer besides Git's commands on a commit. */
export const SCM_GRAPH_ACTION_IDS = {
	compareWith: 'source-control.graph.compare-with',
	compareWithMergeBase: 'source-control.graph.compare-with-merge-base',
	compareWithRemote: 'source-control.graph.compare-with-remote',
	openChanges: 'source-control.graph.open-changes',
	pickReferences: 'source-control.graph.pick-references',
	pickRepository: 'source-control.graph.pick-repository',
	refresh: 'source-control.graph.refresh',
	revealCurrent: 'source-control.graph.reveal-current',
	viewAsList: 'source-control.graph.view-as-list',
	viewAsTree: 'source-control.graph.view-as-tree',
} as const;
