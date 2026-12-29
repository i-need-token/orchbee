import type { ActionResult } from '@orchbee/actions';

import type { WorkbenchAuthorityContext, WorkbenchWorkspacePageOpened } from '../../workbench';
import { handOverServerWorkbenchAction } from './handOverServerWorkbenchAction';
import { readServerWorkbenchAction } from './readServerWorkbenchAction';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';
import { serverWorkbenchResult } from './serverWorkbenchResult';

type OpenAction =
	| {
			readonly kind: 'content.processes.open';
			readonly view: 'ports' | 'processes';
			readonly workspaceId: string;
	  }
	| { readonly kind: 'content.usage.open'; readonly workspaceId: string };

/** Opens a page a Workspace has one of, large in its floating window, or answers with the one it has. */
export async function openServerWorkspacePage(
	context: WorkbenchAuthorityContext,
	session: Pick<ServerWorkbenchSession, 'submit'>,
	action: OpenAction,
): Promise<ActionResult<WorkbenchWorkspacePageOpened>> {
	return serverWorkbenchResult<WorkbenchWorkspacePageOpened>(
		context,
		await session.submit(() =>
			handOverServerWorkbenchAction(
				context,
				readServerWorkbenchAction({ ...action, raised: true }),
			),
		),
		(outcome) =>
			outcome.kind === 'processes-content-opened' || outcome.kind === 'usage-content-opened'
				? {
						kind: 'completed',
						value: {
							contentId: outcome.contentId,
							panelId: outcome.panelId,
							tabId: outcome.tabId,
							terminalContextId: outcome.terminalContextId,
						},
					}
				: { failure: { code: 'unexpected-outcome' }, kind: 'failed' },
	);
}
