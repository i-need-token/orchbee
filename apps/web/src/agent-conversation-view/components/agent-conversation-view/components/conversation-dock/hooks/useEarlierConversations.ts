import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useState } from 'react';

import type { ConversationEarlierList } from '../../../../../agent-conversation-view-ports';
import type { ConversationEarlierListing } from '../../../types/conversation-switches';

/** What the list of earlier conversations has to show: nothing yet, a failure, or the list. */
export type EarlierReading =
	| { readonly kind: 'loading' }
	| { readonly kind: 'failed' }
	| { readonly kind: 'listed'; readonly list: ConversationEarlierList };

const LOADING: EarlierReading = { kind: 'loading' };
const FAILED: EarlierReading = { kind: 'failed' };

/**
 * Lists the Agent's earlier conversations once as the list opens, and again when the person retries.
 * What was listed here before shows meanwhile, and stays where they cannot be listed again.
 */
export function useEarlierConversations({
	last,
	load,
}: Pick<ConversationEarlierListing, 'last' | 'load'>): {
	readonly reading: EarlierReading;
	readonly retry: () => void;
} {
	const [attempt, setAttempt] = useState(0);
	const [reading, setReading] = useState<EarlierReading>(() => {
		const list = last();
		return list === null ? LOADING : { kind: 'listed', list };
	});
	useEffect(() => {
		let current = true;
		const failed = (): void => {
			if (current) setReading((shown) => (shown.kind === 'listed' ? shown : FAILED));
		};
		load()
			.then((list) => {
				if (list === null) failed();
				else if (current) setReading({ kind: 'listed', list });
			})
			.catch(failed);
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
