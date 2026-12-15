import {
	collectPanelLeaves,
	findPanel,
	type PanelLeaf,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchAuthority, WorkbenchAuthorityClosure } from '../types/workbench-authority';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/**
 * An authority whose closes first close the views of the file contents they remove from this
 * window's Panels, so unsaved text is saved or given up before anything leaves; a close the person
 * cancels there closes nothing. A Workspace's or Project's close asks about unsaved text on its own.
 */
export function guardFileContentCloses(
	authority: WorkbenchAuthority,
	runtime: WorkbenchProjectWorkspaceRuntime,
): WorkbenchAuthority {
	return {
		...authority,
		close: async (context, closure) => {
			const contentIds = closedFileContents(runtime, closure);
			if (contentIds.length > 0 && !(await runtime.closeFileContents(contentIds))) {
				return { kind: 'cancelled' };
			}
			return authority.close(context, closure);
		},
	};
}

/** The file contents a close removes: a content's, a whole Panel's, or every Panel's of its Tabs. */
function closedFileContents(
	runtime: WorkbenchProjectWorkspaceRuntime,
	closure: WorkbenchAuthorityClosure,
): readonly string[] {
	const tabs = (terminalContextId: string) =>
		runtime.getTerminalContext(terminalContextId)?.panelWorkspaceStore.getSnapshot().tabs ?? [];
	const files = (panels: readonly PanelLeaf[], only?: string): readonly string[] =>
		panels.flatMap((panel) =>
			panel.contents.flatMap((content) =>
				content.kind === 'file' && (only === undefined || content.contentId === only)
					? [content.contentId]
					: [],
			),
		);
	switch (closure.type) {
		case 'content-close':
		case 'content-close-if-idle':
		case 'panel-close':
		case 'panel-close-if-idle': {
			// A child terminal's close takes no file.
			if ('presentationId' in closure && closure.presentationId !== undefined) return [];
			const tab = tabs(closure.terminalContextId).find(({ tabId }) => tabId === closure.tabId);
			const panel = tab === undefined ? null : findPanel(tab.root, closure.panelId);
			if (panel === null) return [];
			return files([panel], 'contentId' in closure ? closure.contentId : undefined);
		}
		case 'tabs-close':
		case 'tabs-close-if-idle': {
			const closed = new Set(closure.tabIds);
			return files(
				tabs(closure.terminalContextId)
					.filter(({ tabId }) => closed.has(tabId))
					.flatMap(({ root }) => collectPanelLeaves(root)),
			);
		}
		default:
			return [];
	}
}
