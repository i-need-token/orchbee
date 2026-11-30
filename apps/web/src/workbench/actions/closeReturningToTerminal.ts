import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

import type { WorkbenchAuthority, WorkbenchAuthorityClosure } from '../types/workbench-authority';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import type { WorkbenchFocusAfterTabClose } from './workbench-tab-close-focus';

interface CloseFocusOptions {
	readonly handover: WorkbenchTerminalHandover | undefined;
	readonly focusAfterTabClose?: WorkbenchFocusAfterTabClose | undefined;
	readonly markLeft?: (() => void) | undefined;
}

/**
 * Closes through the authority and gives the keyboard to the terminal left shown. As the TUI attaches
 * the neighbour before the close settles, `handover` completes once what closes leaves this Client's
 * view at the Server's acceptance, or else when the close completes. A pointer close from the Tab
 * Strip hands the keyboard to the active Tab left by the removal. Other Tab closes can return to
 * the Panel picked from focus history.
 */
export async function closeReturningToTerminal(
	authority: Pick<WorkbenchAuthority, 'close'>,
	context: ActionExecutionContext,
	closure: WorkbenchAuthorityClosure,
	{ handover, focusAfterTabClose, markLeft }: CloseFocusOptions,
): Promise<ActionResult<void>> {
	// Read before the close, while the focused Panel is still the one the person was in.
	const moveFocus =
		context.source === 'pointer' ? null : (focusAfterTabClose?.prepare(context, closure) ?? null);
	let returned = false;
	const returnKeyboard = (): void => {
		if (returned) return;
		returned = true;
		markLeft?.();
		// A keypress or click since the close began has already moved the keyboard, so focus stays.
		if (moveFocus !== null && handover?.held() === true && !context.signal.aborted) moveFocus();
		handover?.complete();
	};
	const result = await authority.close(
		{
			markCommitted: () => context.markCommitted(),
			markLeft: returnKeyboard,
			signal: context.signal,
		},
		closure,
	);
	if (result.kind === 'completed') returnKeyboard();
	return result;
}
