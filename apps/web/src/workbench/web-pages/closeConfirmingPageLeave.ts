import type { ActionResult } from '@orchbee/actions';

import { listClosedPanels } from '../model/listClosedPanels';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchAuthority,
	WorkbenchAuthorityCloseContext,
	WorkbenchAuthorityClosure,
} from '../types/workbench-authority';
import { confirmPageLeave, type WorkbenchPageLeave } from './confirmPageLeave';

/**
 * Closes, and when a page the close would unload refuses it because it asks before it is left, asks
 * the person about the close's pages the Session knows ask and closes again with `leaveConfirmed`,
 * as often as another of its pages refuses; a content's if-idle close goes again as its plain close,
 * the form that carries it. A person who keeps the pages ends it `page-kept`, as the close was handed
 * over, which no notice repeats.
 */
export async function closeConfirmingPageLeave(
	leave: WorkbenchPageLeave,
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getSnapshot' | 'getTerminalContext'>,
	context: WorkbenchAuthorityCloseContext,
	closure: WorkbenchAuthorityClosure,
	close: WorkbenchAuthority['close'],
): Promise<ActionResult<void>> {
	const result = await confirmPageLeave(
		leave,
		() =>
			listClosedPanels(runtime, closure).flatMap(({ content }) =>
				content.kind === 'web' ? [content.contentId] : [],
			),
		context.signal,
		(leaveConfirmed) =>
			leaveConfirmed
				? close(
						{ ...context, leaveConfirmed },
						closure.type === 'content-close-if-idle'
							? { ...closure, type: 'content-close' }
							: closure,
					)
				: close(context, closure),
		(refusal) => refusal.kind === 'blocked' && refusal.code === 'page-unsaved',
	);
	return result ?? { code: 'page-kept', kind: 'blocked' };
}
