import { useOrchbeeIntl, workbenchTabMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchPanelAgentConversations } from '../types/workbench-panel-agent-conversations';
import { subscribeToNothing } from '../utils/subscribeToNothing';
import { formatWorkbenchAgentProvider } from '../utils/workbench-agent-names';

/** What every view of an Agent reads where the Session reads no conversations. */
function noViews(): number {
	return 0;
}

/**
 * Names a terminal by its Agent's new conversation while its Panel shows the conversation and
 * nothing names that yet, as the conversation's draft does: a Tab that shows a conversation never
 * goes by the shell its Agent runs in.
 */
export function useWorkbenchConversationTitles(
	runtime: WorkbenchProjectWorkspaceRuntime,
	conversations: WorkbenchPanelAgentConversations | undefined,
): void {
	const intl = useOrchbeeIntl();
	const views = conversations?.views;
	const agents = conversations?.agents;
	const readViews = views?.getSnapshot ?? noViews;
	const viewsVersion = React.useSyncExternalStore(
		views?.subscribe ?? subscribeToNothing,
		readViews,
		readViews,
	);
	React.useLayoutEffect(() => {
		const titles = new Map<string, string>();
		for (const [presentationId, { provider }] of agents ?? []) {
			if (views?.peek(presentationId) !== 'conversation') continue;
			titles.set(
				presentationId,
				intl.formatMessage(workbenchTabMessages.newConversationTitle, {
					agent: formatWorkbenchAgentProvider(intl, provider),
				}),
			);
		}
		runtime.titleShownConversations(titles);
	}, [agents, intl, runtime, views, viewsVersion]);
}
