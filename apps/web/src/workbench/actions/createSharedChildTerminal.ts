import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

import {
	findPanel,
	panelTerminalPresentations,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import { takesCreatedPanelFocus } from '../model/takesCreatedPanelFocus';
import { workbenchActiveLocationsEqual } from '../model/workbench-terminal-location-activation';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchAuthority,
	WorkbenchAuthorityChildTerminalCreation,
} from '../types/workbench-authority';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';

interface SharedChildTerminalOptions {
	readonly authority: WorkbenchAuthority;
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
}

/**
 * Asks for a child terminal in a Panel, or a new terminal content of it, then shows it in that Panel
 * and gives it the keyboard, unless the person has moved on while the authority decided, as a new
 * Panel does. Which terminal a Panel shows is this Client's own choice, so the authority's receipt
 * never decides it.
 */
export async function createSharedChildTerminal(
	context: ActionExecutionContext,
	creation: WorkbenchAuthorityChildTerminalCreation,
	{ authority, beginTerminalHandover, runtime }: SharedChildTerminalOptions,
): Promise<ActionResult<void>> {
	const origin = runtime.getSnapshot().activeLocation;
	const handover = beginTerminalHandover();
	const created = await authority.createChildTerminal(context, creation);
	if (created.kind === 'unchanged') return { kind: 'unchanged' };
	if (created.kind !== 'completed') return created;
	if (created.value === undefined) return { kind: 'completed' };
	const { panelId, presentationId, tabId, terminalContextId } = created.value;
	// A publication replaces the store this Client held when it asked.
	const store = runtime.getTerminalContext(terminalContextId)?.panelWorkspaceStore;
	if (
		store !== undefined &&
		takesCreatedPanelFocus({
			handoverHeld: handover.held(),
			sameActiveTab: store.getActiveTabId() === tabId,
			sameLocation: workbenchActiveLocationsEqual(origin, runtime.getSnapshot().activeLocation),
			signalAborted: context.signal.aborted,
		})
	) {
		store.transition({ panelId, tabId, type: 'panel-revealed' });
		const tab = store.getSnapshot().tabs.find((candidate) => candidate.tabId === tabId);
		const panel = tab === undefined ? null : findPanel(tab.root, panelId);
		const child =
			panel === null
				? undefined
				: panelTerminalPresentations(panel).find(
						(terminal) => terminal.presentationId === presentationId,
					);
		// A new terminal content shows in its Panel, as a child terminal shows in its drawer.
		if (creation.content === true && child !== undefined) {
			store.transition({ contentId: child.presentationId, panelId, tabId, type: 'content-shown' });
		} else if (child !== undefined) {
			store.transition({
				childPresentationId: child.presentationId,
				panelId,
				tabId,
				type: 'child-terminal-activated',
			});
		}
		handover.complete();
	}
	return { kind: 'completed' };
}
