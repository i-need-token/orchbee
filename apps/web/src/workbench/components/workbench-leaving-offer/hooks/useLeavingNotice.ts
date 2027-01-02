import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

/** Time to come back to the window, notice the line and decide. */
const LEAVING_MILLISECONDS = 12_000;

interface LeavingNotice {
	readonly onBlur: () => void;
	readonly onFocus: () => void;
	readonly onPointerEnter: () => void;
	readonly onPointerLeave: () => void;
}

/**
 * Ends a notice that nobody has to answer. Its time counts only while the window has the person's
 * keys, since an update often finishes while they are elsewhere, and starts again once the pointer
 * or the focus leaves the notice.
 */
export function useLeavingNotice(onEnd: () => void): LeavingNotice {
	const end = useMemoizedFn(onEnd);
	const [focused, setFocused] = React.useState(false);
	const [hovered, setHovered] = React.useState(false);
	const held = focused || hovered;
	React.useEffect(() => {
		if (held) return undefined;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const count = (): void => {
			clearTimeout(timer);
			if (document.hasFocus()) timer = setTimeout(end, LEAVING_MILLISECONDS);
		};
		count();
		window.addEventListener('blur', count);
		window.addEventListener('focus', count);
		return () => {
			clearTimeout(timer);
			window.removeEventListener('blur', count);
			window.removeEventListener('focus', count);
		};
	}, [end, held]);
	return {
		onBlur: () => setFocused(false),
		onFocus: () => setFocused(true),
		onPointerEnter: () => setHovered(true),
		onPointerLeave: () => setHovered(false),
	};
}
