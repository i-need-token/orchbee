import * as React from 'react';

import { useRingDrag } from './hooks/useRingDrag';
import styles from './RingGroup.module.css';

/** How many rings keep their room whatever else the rail holds. */
const MOST_STANDING = 3;

interface RingGroupProps {
	/** A button for each of `keys`, which it has as `data-limits-ring`. */
	readonly children: React.ReactNode;
	/** What the rings go by, from top to bottom. */
	readonly keys: readonly string[];
	readonly label: string;
	/** What scrolls the rings. */
	readonly ref: React.RefObject<HTMLDivElement | null>;
	/** The key that moves a ring with the arrows, as it moves a row of the Sidebar. */
	readonly reorderModifier: 'ctrl' | 'meta';
	/** Moves a ring to stand above another one, or last for null. */
	readonly onMove: (key: string, before: string | null) => void;
}

/**
 * The rings one below the other, which scroll by themselves. A person puts them in order by dragging
 * one, or with the arrows while it has the keys.
 */
export function RingGroup({
	children,
	keys,
	label,
	onMove,
	ref,
	reorderModifier,
}: RingGroupProps): React.ReactNode {
	const list = React.useRef<HTMLDivElement>(null);
	useRingDrag({ keys, list, onMove, scroller: ref });
	const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
		const { altKey, ctrlKey, key, metaKey, shiftKey, target } = event;
		const held = reorderModifier === 'meta' ? metaKey && !ctrlKey : ctrlKey && !metaKey;
		if (!held || altKey || shiftKey || (key !== 'ArrowUp' && key !== 'ArrowDown')) return;
		const own = target instanceof Element ? target.getAttribute('data-limits-ring') : null;
		const place = keys.findIndex((each) => each === own);
		const moved = keys[place];
		if (moved === undefined) return;
		event.preventDefault();
		const next = key === 'ArrowUp' ? place - 1 : place + 2;
		if (next >= 0 && next <= keys.length) onMove(moved, keys[next] ?? null);
	};
	return (
		<div
			ref={ref}
			aria-label={label}
			className={styles['root']}
			data-many={keys.length > MOST_STANDING || undefined}
			data-slot='workbench-rail-limits'
			role='group'
		>
			<div ref={list} className={styles['rings']} onKeyDown={onKeyDown}>
				{children}
			</div>
		</div>
	);
}
