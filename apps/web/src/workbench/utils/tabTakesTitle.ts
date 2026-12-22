import type { PanelWorkspaceStore } from '../components/workbench-panel-workspace/model/PanelWorkspaceStore';

/**
 * Whether a Tab's menu offers to rename the Tab: one that shows a single file goes by the file's name,
 * and Rename there would read as renaming the file, so only one a person named already offers it.
 */
export function tabTakesTitle(
	store: Pick<PanelWorkspaceStore, 'getSnapshot' | 'getTabTitlePolicies'>,
	tabId: string,
): boolean {
	const root = store.getSnapshot().tabs.find((tab) => tab.tabId === tabId)?.root;
	if (root?.kind !== 'panel' || root.content.kind !== 'file') return true;
	return store
		.getTabTitlePolicies()
		.some((policy) => policy.tabId === tabId && policy.customTitle !== null);
}
