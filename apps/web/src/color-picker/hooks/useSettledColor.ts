import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useRef } from 'react';

/** How long the color has to rest before it counts as the one a person stopped at. */
const PAUSE_MS = 400;

interface SettledColor {
	readonly change: (color: string) => void;
	/** A drag began: nothing settles until it ends. */
	readonly hold: () => void;
	readonly release: () => void;
}

/**
 * Hands over the last of a run of color changes: when a drag lets go, after a pause between keys,
 * and as the caller goes away. A drag then costs one request, not one for every pixel.
 */
export function useSettledColor(onSettled: ((color: string) => void) | undefined): SettledColor {
	const pending = useRef<string | null>(null);
	const held = useRef(false);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const send = useMemoizedFn(() => {
		clearTimeout(timer.current);
		const color = pending.current;
		pending.current = null;
		if (color !== null) onSettled?.(color);
	});
	useEffect(() => () => send(), [send]);
	const change = useMemoizedFn((color: string) => {
		pending.current = color;
		clearTimeout(timer.current);
		if (!held.current) timer.current = setTimeout(send, PAUSE_MS);
	});
	const hold = useMemoizedFn(() => {
		held.current = true;
		clearTimeout(timer.current);
	});
	const release = useMemoizedFn(() => {
		if (!held.current) return;
		held.current = false;
		send();
	});
	return { change, hold, release };
}
