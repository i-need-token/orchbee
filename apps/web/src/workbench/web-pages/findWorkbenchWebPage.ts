import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import { listWorkspaceWebPages, type WorkbenchWebPagePlace } from './listWorkspaceWebPages';

/** The page with this content in any Area of any Workspace the window holds; null where none holds it. */
export function findWorkbenchWebPage(
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getSnapshot' | 'getTerminalContext'>,
	contentId: string,
): WorkbenchWebPagePlace | null {
	for (const workspace of runtime.getSnapshot().workspaces) {
		const page = listWorkspaceWebPages(runtime, workspace).find(
			({ content }) => content.contentId === contentId,
		);
		if (page !== undefined) return page;
	}
	return null;
}
