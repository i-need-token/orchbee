import { startTransition, useEffect, useReducer } from 'react';

import type { ConversationRow } from '../../../../agent-conversation-policy';
import type {
	ConversationTimeline,
	ConversationTimelineInput,
} from '../../../ConversationTimeline';

/**
 * A conversation's rows. A reading the timeline built in the background shows by a transition,
 * which React draws a slice at a time, so that drawing it never holds up scrolling.
 */
export function useConversationRows(
	timeline: ConversationTimeline,
	input: ConversationTimelineInput,
): readonly ConversationRow[] {
	const [, built] = useReducer((count: number) => count + 1, 0);
	useEffect(
		() =>
			timeline.subscribe(() => {
				startTransition(() => built());
			}),
		[timeline],
	);
	return timeline.rows(input);
}
