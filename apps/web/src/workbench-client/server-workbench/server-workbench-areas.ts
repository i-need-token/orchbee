import type { ActionResult } from '@orchbee/actions';
import type { WorkbenchSnapshot } from '@orchbee/workbench-client-protocol';
import type { WorkbenchAreaChange, WorkbenchAreaChangeReceipt } from '../../workbench';

import type { readServerWorkbenchAction } from './readServerWorkbenchAction';
import type { ServerWorkbenchOutcome } from './ServerWorkbenchSession';

/**
 * The boundary right after a Tab among its Area's Tabs. A Panel holds one content, so what a person
 * puts on another Panel opens in a new Tab there, as VS Code opens an editor beside the active one.
 */
function afterTab(
	snapshot: WorkbenchSnapshot,
	terminalContextId: string,
	tabId: string,
): { readonly index?: number } {
	const index = snapshot.terminalContexts
		.find((context) => context.terminalContextId === terminalContextId)
		?.tabs.findIndex((tab) => tab.tabId === tabId);
	return index === undefined || index === -1 ? {} : { index: index + 1 };
}

/** Where a file opens: a file bound for a Panel opens in a new Tab right after that Panel's Tab. */
export function fileOpenDestination(
	destination:
		| { readonly kind: 'float' }
		| { readonly kind: 'panel'; readonly tabId: string; readonly terminalContextId: string },
	snapshot: WorkbenchSnapshot,
):
	| { readonly kind: 'float' }
	| { readonly index?: number; readonly kind: 'new-tab'; readonly terminalContextId: string } {
	return destination.kind === 'float'
		? destination
		: {
				kind: 'new-tab',
				terminalContextId: destination.terminalContextId,
				...afterTab(snapshot, destination.terminalContextId, destination.tabId),
			};
}

/** The Area command a change sends, before the protocol reads it. */
export function areaAction(
	change: WorkbenchAreaChange,
	snapshot: WorkbenchSnapshot,
): Parameters<typeof readServerWorkbenchAction>[0] {
	switch (change.type) {
		case 'content-move': {
			const { destination } = change;
			return {
				contentId: change.contentId,
				destination:
					destination.kind === 'panel'
						? {
								kind: 'new-tab',
								...(destination.terminalContextId === undefined
									? {}
									: { terminalContextId: destination.terminalContextId }),
								...afterTab(
									snapshot,
									destination.terminalContextId ?? change.terminalContextId,
									destination.tabId,
								),
							}
						: destination,
				kind: 'content.move',
				panelId: change.panelId,
				tabId: change.tabId,
				terminalContextId: change.terminalContextId,
			} as const;
		}
		case 'panel-float':
			return {
				destination: { kind: 'float' },
				kind: 'panel.relocate',
				panelId: change.panelId,
				tabId: change.tabId,
				terminalContextId: change.terminalContextId,
			} as const;
		case 'panel-new-tab':
			return {
				destination: {
					kind: 'new-tab',
					terminalContextId: change.targetTerminalContextId,
					...(change.index === undefined ? {} : { index: change.index }),
				},
				kind: 'panel.relocate',
				panelId: change.panelId,
				tabId: change.tabId,
				terminalContextId: change.terminalContextId,
			} as const;
		case 'panel-to-tab':
			// Without a Panel to stand beside, the Panel goes right of every Panel of that Tab.
			return {
				destination: {
					direction: change.direction ?? 'right',
					kind: 'tab',
					tabId: change.targetTabId,
					terminalContextId: change.targetTerminalContextId,
					...(change.targetPanelId === undefined ? {} : { targetPanelId: change.targetPanelId }),
				},
				kind: 'panel.relocate',
				panelId: change.panelId,
				tabId: change.tabId,
				terminalContextId: change.terminalContextId,
			} as const;
		case 'panel-join':
			return {
				destination: {
					kind: 'new-tab',
					terminalContextId: change.targetTerminalContextId,
					...afterTab(snapshot, change.targetTerminalContextId, change.targetTabId),
				},
				kind: 'panel.relocate',
				panelId: change.panelId,
				tabId: change.tabId,
				terminalContextId: change.terminalContextId,
			} as const;
		case 'area-merge':
			return {
				kind: 'area.merge',
				targetTerminalContextId: change.targetTerminalContextId,
				terminalContextId: change.terminalContextId,
			} as const;
		case 'tab-relocate':
			return {
				destination: change.destination,
				kind: 'tab.relocate',
				terminalContextId: change.terminalContextId,
				...(change.moved.kind === 'tab'
					? { tabId: change.moved.tabId }
					: { groupId: change.moved.groupId }),
			} as const;
		case 'area-relocate':
			return {
				area: change.area,
				destination: change.destination,
				kind: 'area.relocate',
				workspaceId: change.workspaceId,
			} as const;
		case 'area-split-ratio':
			return {
				kind: 'area.set-split-ratio',
				previousRatio: change.previousRatio,
				ratio: change.ratio,
				splitId: change.splitId,
				workspaceId: change.workspaceId,
			} as const;
	}
}

/** Where the committed change left what it moved. */
export function areaChanged(
	outcome: ServerWorkbenchOutcome,
): ActionResult<WorkbenchAreaChangeReceipt> {
	switch (outcome.kind) {
		case 'content-moved':
			return {
				kind: 'completed',
				value: {
					contentId: outcome.contentId,
					panelId: outcome.panelId,
					tabId: outcome.tabId,
					terminalContextId: outcome.terminalContextId,
				},
			};
		case 'panel-relocated-to-new-tab':
			return {
				kind: 'completed',
				value: {
					panelId: outcome.panelId,
					tabId: outcome.newTabId,
					terminalContextId: outcome.transfer?.targetTerminalContextId ?? outcome.terminalContextId,
				},
			};
		case 'panel-relocated':
			return {
				kind: 'completed',
				value: {
					panelId: outcome.panelId,
					tabId: outcome.targetTabId,
					terminalContextId: outcome.transfer?.targetTerminalContextId ?? outcome.terminalContextId,
				},
			};
		case 'area-merged':
			return { kind: 'completed', value: { terminalContextId: outcome.targetTerminalContextId } };
		case 'tab-relocated':
			return {
				kind: 'completed',
				value: { tabId: outcome.tabId, terminalContextId: outcome.terminalContextId },
			};
		// An Area keeps what it shows wherever it goes, and a share names no place.
		case 'area-relocated':
		case 'split-ratio-configured':
			return { kind: 'completed' };
		default:
			return { failure: { code: 'unexpected-outcome' }, kind: 'failed' };
	}
}
