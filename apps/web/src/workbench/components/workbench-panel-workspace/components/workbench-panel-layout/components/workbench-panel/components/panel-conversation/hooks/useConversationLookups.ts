import { WorkbenchDirectoryPathSchema } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type {
	LiveCommandList,
	LiveEarlierConversations,
} from '../../../../../../../../../../agent-conversation-live';
import type {
	WorkbenchAgentLookups,
	WorkbenchConversationProvider,
} from '../../../../../../../../../types/workbench-agent-conversations';

/** What a conversation asks the Session of its Agent, each null where the Session lists none of it. */
interface ConversationLookups {
	readonly commands: LiveCommandList | null;
	readonly earlier: LiveEarlierConversations | null;
}

const NONE: ConversationLookups = { commands: null, earlier: null };

/**
 * What the Agent in a Panel's main terminal offers its conversation, as the Session lists it for the
 * folder the terminal stands in: the commands its `/` takes, and its earlier conversations there. A
 * conversation shows only for an Agent on this machine, so the Session looks there. Each list is
 * asked for only when the conversation needs it, and nothing keeps the answers.
 */
export function useConversationLookups(
	lookups: WorkbenchAgentLookups | undefined,
	provider: WorkbenchConversationProvider,
	folder: string | null,
): ConversationLookups {
	return React.useMemo(() => {
		const directory = folder === null ? null : WorkbenchDirectoryPathSchema.safeParse(folder);
		if (lookups === undefined || directory?.success !== true) return NONE;
		const where = { folder: directory.data, machine: 'local', providerId: provider } as const;
		return {
			commands: lookups.serves.commands
				? async () => {
						const outcome = await lookups.lookup({ ...where, kind: 'commands' });
						return outcome?.kind === 'commands' ? outcome.commands.commands : null;
					}
				: null,
			earlier: lookups.serves.conversations
				? async () => {
						const outcome = await lookups.lookup({ ...where, kind: 'conversations' });
						return outcome?.kind === 'conversations' ? outcome.conversations : null;
					}
				: null,
		};
	}, [folder, lookups, provider]);
}
