import { useEffect, useMemo, useSyncExternalStore } from 'react';

import type { ConversationLink } from '../../../../agent-conversation-model';
import type { LinkedConversationState } from '../../../ConversationLinks';
import { useConversationView } from '../contexts/conversation-view-context';

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;
const IDLE: LinkedConversationState = { kind: 'idle' };

/** What a card shows of a conversation it links to, read once asked for; idle for no link. */
export function useLinkedConversation(link: ConversationLink | null): LinkedConversationState {
	const { links } = useConversationView();
	const id = link?.id ?? null;
	const subscribe = useMemo(
		() =>
			id === null
				? NO_SUBSCRIPTION
				: (listener: () => void): (() => void) => links.subscribe(id, listener),
		[id, links],
	);
	const state = useSyncExternalStore(subscribe, () => (id === null ? IDLE : links.state(id)));
	useEffect(() => {
		if (link !== null) links.load(link);
	}, [link, links]);
	return state;
}
