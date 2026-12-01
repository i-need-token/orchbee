import { selectedFileTabs, type FileTab, type FileTabs } from '../../file-overlay';
import type { WorkbenchFileOverlayTabInput } from '../actions/workbench-action-ids';

/**
 * The tab an Action names, or the active one without input; undefined once it closed, and where another
 * Workspace's overlay holds it.
 */
export function namedFileTab(
	{ activeId, tabs }: FileTabs,
	workspaceId: string,
	input: WorkbenchFileOverlayTabInput,
): FileTab | undefined {
	if (input !== undefined && input.workspaceId !== workspaceId) return undefined;
	const id = input === undefined ? activeId : input.tabId;
	return tabs.find((tab) => tab.id === id);
}

/**
 * The tabs an Action that acts on several takes, as VS Code's commands resolve them: the tab it names
 * first, then the others a list names with it, or else those selected with it, which a tab's menu and
 * buttons ask for and a key always takes.
 */
export function actedFileTabs(
	tabs: FileTabs,
	workspaceId: string,
	input: WorkbenchFileOverlayTabInput,
): readonly FileTab[] {
	const named = namedFileTab(tabs, workspaceId, input);
	if (named === undefined) return [];
	if (input?.others !== undefined) {
		const others = new Set(input.others);
		return [named, ...tabs.tabs.filter((tab) => tab !== named && others.has(tab.id))];
	}
	const alone = input !== undefined && input.withSelected !== true;
	return alone ? [named] : selectedFileTabs(tabs, named.id);
}
