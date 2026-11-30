import type {
	ActionExecutionContext,
	ActionInputFor,
	ActionResult,
	ActionRuntime,
	ActionScope,
} from '@orchbee/actions';

import { FILE_OVERLAY_ACTION_IDS, type FileOverlayActionCatalog } from '../../file-overlay';

const OPEN_FILE = FILE_OVERLAY_ACTION_IDS.openFile;

/** What the overlay's open Action opens. */
export type ScmOpenTabInput = ActionInputFor<FileOverlayActionCatalog, typeof OPEN_FILE>;

/**
 * Runs the overlay's open Action for this Action, reporting its refusal or failure as its own. The
 * runtime runs it by its ID as its catalog names it and its validator parses.
 */
export async function openScmTab(
	runtime: ActionRuntime,
	scope: ActionScope,
	context: ActionExecutionContext,
	input: ScmOpenTabInput,
): Promise<ActionResult<void>> {
	context.markCommitted();
	const execution = runtime.execute(OPEN_FILE, input, { scope, source: context.source });
	const result = await execution.completion;
	return result.kind === 'completed' || result.kind === 'unchanged'
		? { kind: 'completed' }
		: result;
}
