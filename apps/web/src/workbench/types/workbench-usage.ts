import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import type { WorkbenchRequest, WorkbenchResponse } from '@orchbee/workbench-client-protocol';

import type { WorkbenchWorkspacePageOpened } from './workbench-workspace-page';

type UsageAction = Extract<WorkbenchRequest, { readonly kind: 'workbench.usage' }>['action'];

/** A machine: `local` for the computer the Session runs on, else a saved one. */
export type WorkbenchPlacement = UsageAction['machine'];
/** What a machine is asked: the report of what its Agents used, or titles of conversations in it. */
export type UsageQuestion = UsageAction['question'];
/** A machine's answer, or why there is none, beside every machine that can be asked now. */
export type UsageOutcome = Extract<
	WorkbenchResponse,
	{ readonly kind: 'workbench.usage.result' }
>['outcome'];

/** What the Agents used on each machine, where the Session asks for it, and the page that shows it. */
export interface WorkbenchUsage {
	/** Opens the page of a Workspace in its floating window, or answers with the one it has. */
	open(
		context: Pick<ActionExecutionContext, 'markCommitted' | 'signal'>,
		page: { readonly workspaceId: string },
	): Promise<ActionResult<WorkbenchWorkspacePageOpened>>;
	/** Asks one machine; rejects where the Session itself gives no answer. */
	ask(
		machine: WorkbenchPlacement,
		question: UsageQuestion,
		signal: AbortSignal,
	): Promise<UsageOutcome>;
}
