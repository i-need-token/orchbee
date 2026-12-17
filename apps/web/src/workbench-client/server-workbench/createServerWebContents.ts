import type { WorkbenchWebContentOpened, WorkbenchWebContents } from '../../workbench';

import { handOverServerWorkbenchAction } from './handOverServerWorkbenchAction';
import { readServerWorkbenchAction } from './readServerWorkbenchAction';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';
import { serverWorkbenchResult } from './serverWorkbenchResult';

/** The Session's commands on web pages, said to the Server as `content.web.*`. */
export function createServerWebContents(
	session: Pick<ServerWorkbenchSession, 'submit'>,
): WorkbenchWebContents {
	return {
		open: async (context, { destination, machine, opener, profile, url, workspaceId }) =>
			serverWorkbenchResult<WorkbenchWebContentOpened>(
				context,
				await session.submit(() =>
					handOverServerWorkbenchAction(
						context,
						readServerWorkbenchAction({
							destination,
							kind: 'content.web.open',
							machine,
							profile,
							workspaceId,
							...(opener === undefined
								? {}
								: { opener: { contentId: opener.contentId, kind: 'page' } }),
							...(url === undefined ? {} : { url }),
						}),
					),
				),
				(outcome) =>
					outcome.kind === 'web-content-opened'
						? {
								kind: 'completed',
								value: {
									contentId: outcome.contentId,
									existing: outcome.existing === true,
									panelId: outcome.panelId,
									tabId: outcome.tabId,
									terminalContextId: outcome.terminalContextId,
								},
							}
						: { failure: { code: 'unexpected-outcome' }, kind: 'failed' },
			),
		setMachine: async (context, { contentId, machine }) =>
			serverWorkbenchResult<void>(
				context,
				await session.submit(() =>
					handOverServerWorkbenchAction(
						context,
						readServerWorkbenchAction({ contentId, kind: 'content.web.set-machine', machine }),
					),
				),
				(outcome) =>
					outcome.kind === 'web-content-updated'
						? { kind: 'completed' }
						: { failure: { code: 'unexpected-outcome' }, kind: 'failed' },
			),
	};
}
