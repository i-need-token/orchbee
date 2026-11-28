import type { WorkbenchFileBarHost } from './workbench-file-bar-host-contract';

/**
 * The Workbench's only entry to its File Bar. The host loads as a chunk of its own where a window
 * offers the File Bar, before the window first renders, so a release build never evaluates it.
 */
export function loadWorkbenchFileBarHost(): Promise<WorkbenchFileBarHost> {
	return import('./workbench-file-bar-host').then((loaded) => loaded.workbenchFileBarHost);
}
