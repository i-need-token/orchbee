import { useSyncExternalStore } from 'react';

import { useConversationView } from '../contexts/conversation-view-context';

function noTicks(): () => void {
	return () => undefined;
}

/** Whether `time` is over, which the view finds within a second of it while on screen; null never is. */
export function useHasPassed(time: number | null): boolean {
	const { clock } = useConversationView();
	return useSyncExternalStore(
		time === null ? noTicks : clock.subscribe,
		() => time !== null && clock.time() >= time,
	);
}
