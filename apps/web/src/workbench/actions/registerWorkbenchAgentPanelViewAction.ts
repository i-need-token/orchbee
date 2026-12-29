import {
	defineAction,
	noActionInput,
	type ActionDisposable,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';

import { findPanel } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchAgentPanelViews } from '../model/WorkbenchAgentPanelViews';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAgentConversations } from '../types/workbench-agent-conversations';
import type { WorkbenchAgentSource } from '../types/workbench-agent-observation';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import { workbenchConversationProvider } from '../utils/workbenchConversationProvider';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from './workbench-action-ids';

interface RegisterWorkbenchAgentPanelViewActionOptions {
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	/** The conversations the Session reads of the Agents in its terminals; hidden without any. */
	readonly conversations: Pick<WorkbenchAgentConversations, 'getReach'> | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly source: WorkbenchAgentSource | undefined;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	readonly views: WorkbenchAgentPanelViews;
}

/** The main terminal of the active Tab's focused Panel; null where it shows none. */
function focusedMainTerminal(runtime: WorkbenchProjectWorkspaceRuntime): string | null {
	const location = runtime.getSnapshot().activeLocation;
	const terminalContext = runtime.getFocusedTerminalContext();
	if (location.kind === 'no-workspace' || terminalContext === null) return null;
	const activeTabId = terminalContext.tabModel.getSnapshot().activeTabId;
	const activeTab = terminalContext.panelWorkspaceStore
		.getSnapshot()
		.tabs.find((tab) => tab.tabId === activeTabId);
	const panel =
		activeTab === undefined ? null : findPanel(activeTab.root, activeTab.focusedPanelId);
	const shown = panel === null ? null : panel.content;
	return shown?.kind === 'terminal' ? shown.primaryPresentation.presentationId : null;
}

/**
 * Switch Between Conversation and Terminal: the focused Panel shows the conversation of the Agent in
 * its main terminal in place of the terminal, or the terminal again, as the switch in its header
 * does, also once the Agent exited and its conversation stays. The terminal keeps running either way; only what this window shows changes, and the keys
 * go to what the Panel shows now once the surface that asked has closed.
 */
export function registerWorkbenchAgentPanelViewAction({
	beginTerminalHandover,
	conversations,
	projectWorkspaceRuntime,
	scope,
	source,
	typedRuntime,
	views,
}: RegisterWorkbenchAgentPanelViewActionOptions): ActionDisposable {
	/** The focused Panel's main terminal, where it can show the conversation of an Agent. */
	const target = (): string | null => {
		const presentationId = focusedMainTerminal(projectWorkspaceRuntime);
		if (presentationId === null) return null;
		const agent = source?.getSnapshot().presentations.get(presentationId)?.agent;
		const shows =
			agent === undefined
				? views.leftOf(presentationId) !== undefined
				: workbenchConversationProvider(agent) !== null &&
					conversations?.getReach().reads(presentationId) === true;
		return shows ? presentationId : null;
	};
	return typedRuntime.register(
		scope,
		defineAction({
			category: { id: 'panels', title: workbenchMessages.actionCategoryPanels },
			execution: {
				concurrency: 'replace-latest',
				concurrencyKey: () => 'agent-panel-view',
				mode: 'foreground',
			},
			getAvailability: () => {
				if (conversations === undefined || source === undefined) return { kind: 'hidden' };
				return target() === null ? { kind: 'disabled' } : { kind: 'enabled' };
			},
			handler: {
				execute: (context) => {
					const presentationId = target();
					if (conversations === undefined || presentationId === null) {
						return { code: 'agent-panel-view-target-unavailable', kind: 'blocked' };
					}
					const handover = beginTerminalHandover();
					context.markCommitted();
					views.toggle(presentationId);
					handover.complete();
					return { kind: 'completed' };
				},
			},
			id: WORKBENCH_ACTION_IDS.toggleActiveAgentPanelView,
			input: noActionInput,
			title: workbenchMessages.panelAgentView,
		}),
	);
}
