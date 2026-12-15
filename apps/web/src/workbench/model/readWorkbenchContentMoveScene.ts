import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/** An Area of Tabs a content can become a new Tab of, named as its Tab row shows it now. */
interface WorkbenchContentMoveArea {
	readonly floating: boolean;
	/** The title of the Tab the Area shows; empty while it holds no Tab. */
	readonly name: string;
	readonly terminalContextId: string;
}

/** What a content's Move to list offers beyond its own Panel. */
export interface WorkbenchContentMoveScene {
	/** The Workspace's other Areas of Tabs: the one in its layout first, then its floating windows. */
	readonly areas: readonly WorkbenchContentMoveArea[];
	/** Whether the content's own Area is a floating window. */
	readonly floating: boolean;
	/** The own Area's Tabs in its Tab row's order, with their titles. */
	readonly tabs: readonly { readonly tabId: string; readonly title: string }[];
}

/**
 * Where a content of an Area of Tabs can move, read as its menu opens: the Area's Tabs, and the
 * Workspace's other Areas, each named by the Tab it shows, as an Area menu names one.
 */
export function readWorkbenchContentMoveScene(
	runtime: WorkbenchProjectWorkspaceRuntime,
	terminalContextId: string,
): WorkbenchContentMoveScene | null {
	const workspace = runtime
		.getSnapshot()
		.workspaces.find(
			(each) =>
				each.terminalContextId === terminalContextId ||
				each.floatingTerminalContextIds?.includes(terminalContextId) === true,
		);
	const own = runtime.getTerminalContext(terminalContextId);
	if (workspace === undefined || own === null) return null;
	const areas: WorkbenchContentMoveArea[] = [];
	for (const [id, floating] of [
		[workspace.terminalContextId, false] as const,
		...(workspace.floatingTerminalContextIds ?? []).map((each) => [each, true] as const),
	]) {
		const tabs = id === terminalContextId ? undefined : runtime.getTerminalContext(id)?.tabModel;
		if (tabs === undefined) continue;
		const { activeTabId, tabs: shown } = tabs.getSnapshot();
		const name = (shown.find((tab) => tab.id === activeTabId) ?? shown[0])?.title ?? '';
		areas.push({ floating, name, terminalContextId: id });
	}
	return {
		areas,
		floating: workspace.terminalContextId !== terminalContextId,
		tabs: own.tabModel.getSnapshot().tabs.map((tab) => ({ tabId: tab.id, title: tab.title })),
	};
}
