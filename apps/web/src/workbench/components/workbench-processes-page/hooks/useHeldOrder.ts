import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

/** How long the rows keep their places after the person last moved over them or pressed a key. */
const HOLD_MILLISECONDS = 3_000;

interface HeldOrder {
	readonly held: boolean;
	/** A menu of the rows opened or closed. */
	readonly holdOpen: (open: boolean) => void;
	/** The person moved over the rows, or pressed a key among them. */
	readonly touch: () => void;
}

/**
 * Whether sorted rows keep their places, so that none moves from under the pointer or a menu: while
 * the person is at them, and for a moment after.
 */
export function useHeldOrder(): HeldOrder {
	const [open, setOpen] = React.useState(false);
	const [touched, setTouched] = React.useState(false);
	const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
	const touch = useMemoizedFn(() => {
		clearTimeout(timer.current);
		timer.current = setTimeout(() => setTouched(false), HOLD_MILLISECONDS);
		setTouched(true);
	});
	React.useEffect(() => () => clearTimeout(timer.current), []);
	return { held: open || touched, holdOpen: setOpen, touch };
}
