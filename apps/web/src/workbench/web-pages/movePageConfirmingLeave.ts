import type { ActionResult } from '@orchbee/actions';

import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchWebContents } from '../types/workbench-web-contents';
import { confirmPageLeave } from './confirmPageLeave';

/**
 * Moves a web page to another machine or profile, which loads it again, and when the page refuses
 * because it asks before it is left, asks the person whether to leave it and moves it again with
 * `leaveConfirmed`. A person who keeps the page ends it `page-kept`, as the move was handed over,
 * which no notice repeats.
 */
export async function movePageConfirmingLeave(
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'askToLeavePages'>,
	webContents: Pick<WorkbenchWebContents, 'watchPagesConfirmingLeave'>,
	contentId: string,
	signal: AbortSignal,
	move: (leaveConfirmed: boolean) => Promise<ActionResult<void>>,
): Promise<ActionResult<void>> {
	const result = await confirmPageLeave(
		{
			ask: (contentIds, asked) => runtime.askToLeavePages(contentIds, asked),
			watch: webContents.watchPagesConfirmingLeave,
		},
		() => [contentId],
		signal,
		move,
		(refusal) => refusal.kind === 'blocked' && refusal.code === 'page-unsaved',
	);
	return result ?? { code: 'page-kept', kind: 'blocked' };
}
