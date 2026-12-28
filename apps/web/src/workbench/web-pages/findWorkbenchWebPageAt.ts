import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { listWorkspaceWebPages, type WorkbenchWebPagePlace } from './listWorkspaceWebPages';
import { webPageHref } from './webPageHref';

/** An address of a machine, as a page of a Workspace shows it. */
interface WorkbenchWebPageAddress {
	readonly machine: string;
	/** As `webPageHref` writes it. */
	readonly url: string;
	readonly workspaceId: string;
}

/**
 * The page of a Workspace, docked or floating, that shows an address of a machine now, one with the
 * Default profile before any other; null where none does.
 */
export function findWorkbenchWebPageAt(
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getSnapshot' | 'getTerminalContext'>,
	webPages: Pick<WorkbenchWebPages, 'getSnapshot'>,
	{ machine, url, workspaceId }: WorkbenchWebPageAddress,
): WorkbenchWebPagePlace | null {
	const workspace = runtime.getSnapshot().workspaces.find(({ id }) => id === workspaceId);
	if (workspace === undefined) return null;
	const { pages } = webPages.getSnapshot();
	const there = listWorkspaceWebPages(runtime, workspace).filter(({ content }) => {
		if (content.machine !== machine) return false;
		const shown = pages.get(content.contentId)?.url ?? content.url;
		return shown !== null && webPageHref(shown) === url;
	});
	return there.find(({ content }) => content.profile.kind === 'default') ?? there[0] ?? null;
}
