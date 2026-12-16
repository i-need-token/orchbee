import { useSyncExternalStore } from 'react';

import { useConversationView } from '../contexts/conversation-view-context';

/**
 * The time a counter of something under way shows, which moves on once a second while the view is
 * on screen.
 */
export function useConversationTime(): number {
	const { clock } = useConversationView();
	return useSyncExternalStore(clock.subscribe, clock.time);
}
