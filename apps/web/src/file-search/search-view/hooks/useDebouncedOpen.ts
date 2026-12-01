import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

/** VS Code's Search view's pause that ends a burst of opens. */
const BURST_PAUSE = 75;

/**
 * Opens as VS Code's Search view does, through `Event.debounce` with a leading event: the first row of
 * a burst at once and, once the burst pauses, its last, so a held arrow key opens no row it passes.
 */
export function useDebouncedOpen<T>(open: (row: T) => void): (row: T) => void {
	const openRow = useMemoizedFn(open);
	const pause = React.useRef<ReturnType<typeof setTimeout> | null>(null);
	React.useEffect(
		() => () => {
			if (pause.current !== null) clearTimeout(pause.current);
			pause.current = null;
		},
		[],
	);
	return useMemoizedFn((row: T) => {
		const first = pause.current === null;
		if (pause.current !== null) clearTimeout(pause.current);
		pause.current = setTimeout(() => {
			pause.current = null;
			if (!first) openRow(row);
		}, BURST_PAUSE);
		if (first) openRow(row);
	});
}
