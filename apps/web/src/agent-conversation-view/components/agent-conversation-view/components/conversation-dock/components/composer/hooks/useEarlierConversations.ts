import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useState } from 'react';

import type { ConversationEarlierList } from '../../../../../../../agent-conversation-view-ports';

/** What the list of earlier conversations has to show: nothing yet, a failure, or the list. */
export type EarlierReading =
	| { readonly kind: 'loading' }
	| { readonly kind: 'failed' }
	| { readonly kind: 'listed'; readonly list: ConversationEarlierList };

const LOADING: EarlierReading = { kind: 'loading' };
const FAILED: EarlierReading = { kind: 'failed' };

/** Lists the Agent's earlier conversations once as the list opens, and again when the person retries. */
export function useEarlierConversations(load: () => Promise<ConversationEarlierList | null>): {
	readonly reading: EarlierReading;
	readonly retry: () => void;
} {
	const [attempt, setAttempt] = useState(0);
	const [reading, setReading] = useState<EarlierReading>(LOADING);
	useEffect(() => {
		let current = true;
		load()
			.then((list) => {
				if (current) setReading(list === null ? FAILED : { kind: 'listed', list });
			})
			.catch(() => {
				if (current) setReading(FAILED);
			});
		return () => {
			current = false;
		};
	}, [attempt, load]);
	const retry = useMemoizedFn(() => {
		setReading(LOADING);
		setAttempt((count) => count + 1);
	});
	return { reading, retry };
}
