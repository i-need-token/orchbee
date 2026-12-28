import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

/** How long a card shows before it counts as looked at: one the pointer only passed goes sooner. */
const LOOKED_AT_MILLISECONDS = 1_000;

/** Calls `onRead` as the card that holds the caller goes, once the person has looked at it. */
export function useReadCard(onRead: () => void): void {
	const read = useMemoizedFn(onRead);
	React.useEffect(() => {
		const shownAt = performance.now();
		return () => {
			if (performance.now() - shownAt >= LOOKED_AT_MILLISECONDS) read();
		};
	}, [read]);
}
