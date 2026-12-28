import { useOrchbeeIntl, workbenchTabMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { ShownConversationName } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchConversationAgent } from '../types/workbench-agent-conversations';
import type { WorkbenchPanelAgentConversations } from '../types/workbench-panel-agent-conversations';
import { subscribeToNothing } from '../utils/subscribeToNothing';
import { formatWorkbenchAgentProvider } from '../utils/workbench-agent-names';

/** What every view of an Agent reads where the Session reads no conversations. */
function noViews(): number {
	return 0;
}

const NO_AGENTS: ReadonlyMap<string, WorkbenchConversationAgent> = new Map();

/**
 * Names a terminal by its Agent's conversation while its Panel shows that, also while the Agent starts
 * and once it exited there: by the title this window reads of it until the Session sends one, which it
 * keeps after its Agent exited, and before there is a title as a new conversation, as its draft does,
 * or by its Agent alone where that left one this window has yet to read. A Tab that shows a
 * conversation never goes by the shell its Agent runs in.
 */
export function useWorkbenchConversationTitles(
	runtime: WorkbenchProjectWorkspaceRuntime,
	conversations: WorkbenchPanelAgentConversations | undefined,
): void {
	const intl = useOrchbeeIntl();
	const views = conversations?.views;
	const agents = conversations?.agents ?? NO_AGENTS;
	const readViews = views?.getSnapshot ?? noViews;
	const viewsVersion = React.useSyncExternalStore(
		views?.subscribe ?? subscribeToNothing,
		readViews,
		readViews,
	);
	React.useLayoutEffect(() => {
		const names = new Map<string, ShownConversationName>();
		const starting = views?.starting(agents) ?? NO_AGENTS;
		const left = views?.left(agents) ?? NO_AGENTS;
		for (const [presentationId, { provider }] of [...agents, ...left, ...starting]) {
			if (views?.peek(presentationId) !== 'conversation') continue;
			const agent = formatWorkbenchAgentProvider(intl, provider);
			const kept = views.records.panels.get(presentationId)?.conversationId ?? null;
			names.set(presentationId, {
				untitled:
					kept === null || agents.has(presentationId) || starting.has(presentationId)
						? intl.formatMessage(workbenchTabMessages.newConversationTitle)
						: agent,
				title: views.titleOf(presentationId),
			});
		}
		runtime.nameShownConversations(names);
	}, [agents, intl, runtime, views, viewsVersion]);
}
