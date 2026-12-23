import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchWebContents } from '../types/workbench-web-contents';
import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { findWorkbenchWebPage } from './findWorkbenchWebPage';
import { movePageConfirmingLeave } from './movePageConfirmingLeave';

/** Opens an address in a page of the layout, on the machine the address is of. */
export type OpenWebPageAddress = (
	context: Pick<ActionExecutionContext, 'markCommitted' | 'signal'>,
	page: { readonly contentId: string; readonly machine: string; readonly url: string },
) => Promise<ActionResult<void>>;

/**
 * Opens an address in a page, which moves to the address's machine first where it is on another. The
 * window hears that the page moved before it is told the address, so that the address never loads on
 * the machine the page was on.
 */
export function createWebPageAddressOpening(
	runtime: WorkbenchProjectWorkspaceRuntime,
	webContents: WorkbenchWebContents,
	webPages: Pick<WorkbenchWebPages, 'navigate'>,
): OpenWebPageAddress {
	return async (context, { contentId, machine, url }) => {
		const page = findWorkbenchWebPage(runtime, contentId);
		if (page === null) return { code: 'scope-changed', kind: 'blocked' };
		if (page.content.machine === machine) context.markCommitted();
		else {
			const moved = await movePageConfirmingLeave(
				runtime,
				webContents,
				contentId,
				context.signal,
				(leaveConfirmed) => webContents.setMachine(context, { contentId, leaveConfirmed, machine }),
			);
			if (moved.kind !== 'completed' && moved.kind !== 'unchanged') return moved;
		}
		webPages.navigate(contentId, { kind: 'open', url });
		return { kind: 'completed' };
	};
}
