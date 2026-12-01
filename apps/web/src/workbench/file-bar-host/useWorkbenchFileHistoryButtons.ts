import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { resolveWorkbenchFocusRegionFromTarget } from '../utils/workbench-focus-dom';

type FileHistoryDirection = 'back' | 'forward';

/** What a mouse's fourth and fifth buttons go to, by the number each press carries. */
const BUTTONS: Readonly<Partial<Record<number, FileHistoryDirection>>> = {
	3: 'back',
	4: 'forward',
};

/**
 * VS Code's Go Back and Go Forward by a mouse's fourth and fifth buttons, over the file overlay and
 * the File Bar, where the buttons then do not move through the window's own history.
 */
export function useWorkbenchFileHistoryButtons(
	rootReference: React.RefObject<HTMLElement | null>,
	offered: boolean,
	go: (direction: FileHistoryDirection) => void,
): void {
	const invoke = useMemoizedFn(go);
	React.useEffect(() => {
		const root = rootReference.current;
		if (!offered || root === null) return undefined;
		const onButton = (event: MouseEvent): void => {
			const direction = BUTTONS[event.button];
			if (direction === undefined) return;
			const region = resolveWorkbenchFocusRegionFromTarget(event.target);
			if (region !== 'file-bar' && region !== 'file-overlay') return;
			event.preventDefault();
			event.stopPropagation();
			if (event.type === 'mousedown') invoke(direction);
		};
		root.addEventListener('mousedown', onButton, true);
		root.addEventListener('mouseup', onButton, true);
		return () => {
			root.removeEventListener('mousedown', onButton, true);
			root.removeEventListener('mouseup', onButton, true);
		};
	}, [invoke, offered, rootReference]);
}
