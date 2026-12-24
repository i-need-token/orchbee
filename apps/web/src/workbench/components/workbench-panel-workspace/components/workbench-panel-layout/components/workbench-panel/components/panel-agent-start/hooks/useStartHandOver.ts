import { useMemoizedFn } from '@orchbee/foundation/react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type { LiveConversationActivity } from '../../../../../../../../../../agent-conversation-live';
import type { AgentConversation } from '../../../../../../../../../../agent-conversation-model';
import type { ConversationSnapshot } from '../../../../../../../../../../agent-conversation-view';
import type { WorkbenchAgentStarts } from '../../../../../../../../../model/WorkbenchAgentStarts';
import type {
	WorkbenchConversationHold,
	WorkbenchConversationSessions,
	WorkbenchConversationShown,
} from '../../../../../../../../../model/WorkbenchConversationSessions';
import type { WorkbenchConversationProvider } from '../../../../../../../../../types/workbench-agent-conversations';
import { subscribeToNothing } from '../../../../../../../../../utils/subscribeToNothing';

const WORKING: LiveConversationActivity = 'working';
const NOTHING_SHOWN = (): WorkbenchConversationShown | null => null;
const NO_SNAPSHOT = (): ConversationSnapshot | null => null;

/**
 * Whether the conversation holds a message from the person that its Agent took: in the conversation
 * of a start its first message, however the Agent recorded it, and in an earlier one that a start
 * goes to any of those it holds already.
 */
function holdsTakenMessage(conversation: AgentConversation): boolean {
	return conversation.entries.some(
		(entry) =>
			entry.kind === 'turn' &&
			((entry.prompt !== null && entry.prompt.sending === null) ||
				entry.items.some((item) => item.kind === 'user-message' && item.sending === null)),
	);
}

/**
 * The conversation of the Agent a page starts, held while the start is under way so that it takes
 * over from the page once it holds the first message, in that moment, as it shows then, so that the
 * message never leaves the Panel in between; an earlier conversation takes over as it shows, with no
 * empty Panel before it. What it shows meanwhile says why it does not take over yet; null while no
 * start is under way.
 */
export function useStartHandOver(
	sessions: WorkbenchConversationSessions,
	starts: WorkbenchAgentStarts,
	presentationId: TerminalPresentationId,
	provider: WorkbenchConversationProvider | null,
	workspace: string | null,
	starting: boolean,
): WorkbenchConversationShown | null {
	const opening = useMemoizedFn(() =>
		provider === null ? null : { activity: WORKING, provider, workspace },
	);
	const follows = starting && provider !== null;
	const [hold, setHold] = React.useState<WorkbenchConversationHold | null>(null);
	React.useEffect(() => {
		const start = follows ? opening() : null;
		if (start === null) return undefined;
		const held = sessions.hold(presentationId, start);
		setHold(held);
		return () => {
			held.release();
			setHold((now) => (now === held ? null : now));
		};
	}, [follows, opening, presentationId, sessions]);
	const shownNow: () => WorkbenchConversationShown | null = hold?.getSnapshot ?? NOTHING_SHOWN;
	const shown = React.useSyncExternalStore(
		hold?.subscribe ?? subscribeToNothing,
		shownNow,
		shownNow,
	);
	// The record's copy of the message can come in a conversation that already shows.
	const feed = shown?.kind === 'shown' ? shown.feed : null;
	const current: () => ConversationSnapshot | null = feed?.current ?? NO_SNAPSHOT;
	const snapshot = React.useSyncExternalStore(
		feed?.subscribe ?? subscribeToNothing,
		current,
		current,
	);
	const holdsFirst = snapshot !== null && holdsTakenMessage(snapshot.conversation);
	React.useEffect(() => {
		if (holdsFirst) starts.handOver(presentationId);
	}, [holdsFirst, presentationId, starts]);
	return shown;
}
