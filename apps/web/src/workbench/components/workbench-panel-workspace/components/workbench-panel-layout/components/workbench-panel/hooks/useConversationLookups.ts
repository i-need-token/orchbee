import {
	type TerminalPresentationId,
	WorkbenchDirectoryPathSchema,
	WorkbenchPlacementSchema,
} from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type {
	LiveCommandList,
	LiveEarlierConversations,
} from '../../../../../../../../agent-conversation-live';
import type {
	WorkbenchAgentLookups,
	WorkbenchConversationProvider,
} from '../../../../../../../types/workbench-agent-conversations';
import type { WorkbenchPanelAgentConversations } from '../../../../../../../types/workbench-panel-agent-conversations';
import { conversationElsewhere } from '../utils/conversationElsewhere';

/** What a conversation asks the Session of its Agent, each null where the Session lists none of it. */
interface ConversationLookups {
	readonly commands: LiveCommandList | null;
	readonly earlier: LiveEarlierConversations | null;
	/** The folder both are of; null where nothing tells it. */
	readonly folderNow: () => Promise<string | null>;
}

const NONE: ConversationLookups = {
	commands: null,
	earlier: null,
	folderNow: () => Promise.resolve(null),
};

/**
 * What the Agent in a Panel's main terminal offers its conversation, as the Session lists it for the
 * folder the terminal stands in on its `machine`: the commands its `/` takes, and its earlier
 * conversations there. Each list is asked for only when the conversation needs it, and nothing keeps
 * the answers. A terminal reports
 * its folder only while it shows, so where `folder` is null, as for a conversation shown from the
 * start, `readFolder` asks the Session where the terminal stands. A conversation that is open in
 * another terminal of the Session than the Panel's own `presentationId` is gone to there, through
 * `showConversation`; its own may still be named for the one its Agent just left.
 */
export function useConversationLookups(
	lookups: WorkbenchAgentLookups | undefined,
	presentationId: TerminalPresentationId,
	provider: WorkbenchConversationProvider,
	machine: string,
	folder: string | null,
	readFolder: (() => Promise<string | null>) | undefined,
	showConversation: WorkbenchPanelAgentConversations['showConversation'],
): ConversationLookups {
	return React.useMemo(() => {
		const reported = WorkbenchDirectoryPathSchema.safeParse(folder);
		const placement = WorkbenchPlacementSchema.safeParse(machine);
		if (
			lookups === undefined ||
			!placement.success ||
			(!reported.success && readFolder === undefined)
		) {
			return NONE;
		}
		const where = async () => {
			const directory = reported.success
				? reported
				: WorkbenchDirectoryPathSchema.safeParse(await readFolder?.());
			return directory.success
				? { folder: directory.data, machine: placement.data, providerId: provider }
				: null;
		};
		return {
			commands: lookups.serves.commands
				? async () => {
						const place = await where();
						if (place === null) return null;
						const outcome = await lookups.lookup({ ...place, kind: 'commands' });
						return outcome?.kind === 'commands' ? outcome.commands.commands : null;
					}
				: null,
			earlier: lookups.serves.conversations
				? async () => {
						const place = await where();
						if (place === null) return null;
						const outcome = await lookups.lookup({ ...place, kind: 'conversations' });
						if (outcome?.kind !== 'conversations') return null;
						const { conversations, more } = outcome.conversations;
						return {
							conversations: conversations.map(({ id, last, lastActive, openIn, title }) => ({
								id,
								last: last ?? null,
								lastActive,
								open:
									openIn === undefined ||
									(openIn.kind === 'presentation' && openIn.presentationId === presentationId)
										? null
										: conversationElsewhere(openIn, showConversation),
								title,
							})),
							more,
						};
					}
				: null,
			folderNow: async () => (await where())?.folder ?? null,
		};
	}, [folder, lookups, machine, presentationId, provider, readFolder, showConversation]);
}
