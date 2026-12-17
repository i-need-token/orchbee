import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FloatingFrameModeEvent } from '../../../../model';

interface FloatingFrameEscapeOptions {
	readonly dispatch: (event: FloatingFrameModeEvent) => void;
	/** Gives the keys to the terminal behind the frame. */
	readonly focusTerminal: () => void;
	readonly frameReference: React.RefObject<HTMLElement | null>;
	/** Whether the frame shows at all. */
	readonly present: boolean;
	/** Whether the frame shows as picture-in-picture. */
	readonly shrunk: boolean;
}

/**
 * Esc that nothing in the frame took: the focused widget, a field, a terminal or a drag takes its own
 * first, and the menus and pickers the frame's controls open lie outside it. The open frame shrinks
 * to picture-in-picture with the keys in the current terminal, as a press on the scrim does; in
 * picture-in-picture the terminal takes the keys. It is no shortcut binding, so the frame hears Esc
 * last, as it bubbles past React's root: content another component draws into the frame counts as
 * the frame's own.
 */
export function useFloatingFrameEscape({
	dispatch,
	focusTerminal,
	frameReference,
	present,
	shrunk,
}: FloatingFrameEscapeOptions): void {
	const escape = useMemoizedFn((event: KeyboardEvent) => {
		if (
			event.key !== 'Escape' ||
			event.defaultPrevented ||
			event.isComposing ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey ||
			!(event.target instanceof Node) ||
			frameReference.current?.contains(event.target) !== true
		) {
			return;
		}
		event.preventDefault();
		if (shrunk) focusTerminal();
		else dispatch({ type: 'dismissed' });
	});
	React.useEffect(() => {
		if (!present) return undefined;
		document.addEventListener('keydown', escape);
		return () => document.removeEventListener('keydown', escape);
	}, [escape, present]);
}
