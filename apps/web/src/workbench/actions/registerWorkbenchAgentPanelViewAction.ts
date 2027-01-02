import {
	defineAction,
	noActionInput,
	type ActionDisposable,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';

import type { WorkbenchAgentPanelViews } from '../model/WorkbenchAgentPanelViews';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAgentConversations } from '../types/workbench-agent-conversations';
import type { WorkbenchAgentSource } from '../types/workbench-agent-observation';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import { resolveActiveTerminalPresentationId } from '../utils/resolveActiveTerminalPresentationId';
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

/**
 * Switch Between Conversation and Terminal: the terminal the focused Panel shows, its main one or the
 * child its drawer is open on, gives its place to the conversation of the Agent in it, or takes it
 * back, as the switch in the header above it does, also once the Agent exited and its conversation
 * stays. The terminal keeps running either way; only what this window shows changes, and the keys go
 * to what the Panel shows now once the surface that asked has closed.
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
	/** The terminal the focused Panel shows, where the conversation of an Agent can take its place. */
	const target = (): string | null => {
		const presentationId = resolveActiveTerminalPresentationId(projectWorkspaceRuntime);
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
