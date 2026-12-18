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
 * asked for only when the conversation needs it, and nothing keeps the answers. A terminal reports
 * its folder only while it shows, so where `folder` is null, as for a conversation shown from the
 * start, `readFolder` asks the Session where the terminal stands.
 */
export function useConversationLookups(
	lookups: WorkbenchAgentLookups | undefined,
	provider: WorkbenchConversationProvider,
	folder: string | null,
	readFolder: (() => Promise<string | null>) | undefined,
): ConversationLookups {
	return React.useMemo(() => {
		const reported = WorkbenchDirectoryPathSchema.safeParse(folder);
		if (lookups === undefined || (!reported.success && readFolder === undefined)) return NONE;
		const where = async () => {
			const directory = reported.success
				? reported
				: WorkbenchDirectoryPathSchema.safeParse(await readFolder?.());
			return directory.success
				? ({ folder: directory.data, machine: 'local', providerId: provider } as const)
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
						return outcome?.kind === 'conversations' ? outcome.conversations : null;
					}
				: null,
		};
	}, [folder, lookups, provider, readFolder]);
}
