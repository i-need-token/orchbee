import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

/** Runs what it is given once the component has rendered, and shows, what changed meanwhile. */
export function useAfterRender(): (run: () => void) => void {
	const pending = React.useRef<(() => void)[]>([]);
	const [, render] = React.useReducer((count: number) => count + 1, 0);
	React.useEffect(() => {
		for (const run of pending.current.splice(0)) run();
	});
	return useMemoizedFn((run: () => void) => {
		pending.current.push(run);
		render();
	});
}
