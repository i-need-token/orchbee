import {
	workbenchAgentTakesConversation,
	type TerminalPresentationId,
} from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type {
	LiveEarlierConversations,
	LiveInputSources,
} from '../../../../../../../../agent-conversation-live';
import type { ConversationActions } from '../../../../../../../../agent-conversation-view';
import type { WorkbenchConversationProvider } from '../../../../../../../types/workbench-agent-conversations';
import type { WorkbenchPanelAgentConversations } from '../../../../../../../types/workbench-panel-agent-conversations';
import type { WorkbenchPanelWorkspaceView } from '../../../../../types/panel-workspace-view';
import { useConversationFiles } from './useConversationFiles';
import { useConversationLookups } from './useConversationLookups';

/** What a Panel's conversation takes from where its Agent runs, or is to start. */
interface ConversationSources {
	/** The Agent's earlier conversations in its folder; null where the Session lists none. */
	readonly earlier: LiveEarlierConversations | null;
	readonly input: LiveInputSources;
	/** Opens one of those in a new Tab beside the Panel's own; null where none can. */
	readonly openInTab: ConversationActions['openConversationInTab'] | null;
}

/**
 * What the conversation of the Agent in a Panel takes from where that Agent runs, or, for one that
 * has not started, from where it is to, on `machine`: the files of its folder, `folder` or the one the
 * Session says its terminal stands in, its commands and its earlier conversations there, with the way to one in a
 * new Tab, and the place its machine keeps the files the person adds.
 */
export function useConversationSources(
	conversations: WorkbenchPanelAgentConversations,
	view: WorkbenchPanelWorkspaceView,
	panelId: string,
	presentationId: TerminalPresentationId,
	provider: WorkbenchConversationProvider,
	machine: string,
	folder: string | null,
): ConversationSources {
	const {
		lookups,
		showConversation,
		starts,
		storeFile: storeTerminalFile,
		terminalFolder,
		views,
	} = conversations;
	const findFiles = useConversationFiles(view, panelId, presentationId);
	const readFolder = React.useMemo(
		() =>
			terminalFolder === undefined ? undefined : () => terminalFolder(panelId, presentationId),
		[panelId, presentationId, terminalFolder],
	);
	const { commands, earlier, folderNow } = useConversationLookups(
		lookups,
		presentationId,
		provider,
		machine,
		folder,
		readFolder,
		showConversation,
	);
	// A new Tab on another machine has none of the conversations here.
	const openConversation = starts?.newTabMachine === machine ? starts.openConversation : undefined;
	const besideTabId = view.activeTab?.tabId;
	const openInTab = React.useMemo((): ConversationSources['openInTab'] => {
		if (
			openConversation === undefined ||
			besideTabId === undefined ||
			!workbenchAgentTakesConversation(provider)
		) {
			return null;
		}
		return ({ id, title }) => {
			views.opensInTab(id, title);
			const open = (of: string | null) =>
				openConversation(provider, { besideTabId, folder: of, id });
			folderNow().then(open, () => open(null));
		};
	}, [besideTabId, folderNow, openConversation, provider, views]);
	return React.useMemo(
		() => ({
			earlier,
			input: {
				commands,
				findFiles,
				storeFile:
					storeTerminalFile === undefined
						? null
						: (file, progress) => storeTerminalFile(presentationId, file, progress),
			},
			openInTab,
		}),
		[commands, earlier, findFiles, openInTab, presentationId, storeTerminalFile],
	);
}
