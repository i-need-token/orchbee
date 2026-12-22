import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef } from 'react';

/** How long a request takes no click or key once it shows: the interval of a double click. */
const ARMING_MS = 500;

/**
 * Whether a request's card takes clicks and keys: not in the first half second after the request
 * shows, so that a press meant for what was there before, or a double click's second press, never
 * answers a request that has just appeared.
 */
export function useArmed(requestId: string): () => boolean {
	const shownAt = useRef(Number.POSITIVE_INFINITY);
	useLayoutEffect(() => {
		shownAt.current = performance.now();
	}, [requestId]);
	return useMemoizedFn(() => performance.now() - shownAt.current >= ARMING_MS);
}
