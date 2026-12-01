import { useRef, type PointerEvent, type ReactNode } from 'react';

import styles from './ColumnSash.module.css';

interface ColumnSashProps {
	/** The pointer moved this far to the right from where the drag began, in CSS pixels. */
	readonly onDrag: (offset: number) => void;
	readonly onDragEnd?: (() => void) | undefined;
	readonly onDragStart: () => void;
	/** A double-click, which puts the boundary back where VS Code has it by default. */
	readonly onReset: () => void;
}

/**
 * VS Code's sash between two columns: a thin band on their boundary that resizes them by dragging.
 * It answers the pointer only, as VS Code's sashes do.
 */
export function ColumnSash({
	onDrag,
	onDragEnd,
	onDragStart,
	onReset,
}: ColumnSashProps): ReactNode {
	const origin = useRef<number | null>(null);
	const end = (event: PointerEvent<HTMLDivElement>): void => {
		if (origin.current === null) return;
		origin.current = null;
		if (event.currentTarget.hasPointerCapture(event.pointerId)) {
			event.currentTarget.releasePointerCapture(event.pointerId);
		}
		onDragEnd?.();
	};
	return (
		<div
			aria-hidden='true'
			className={styles['sash']}
			data-slot='column-sash'
			onDoubleClick={onReset}
			onPointerCancel={end}
			onPointerDown={(event) => {
				if (event.button !== 0) return;
				event.preventDefault();
				event.currentTarget.setPointerCapture(event.pointerId);
				origin.current = event.clientX;
				onDragStart();
			}}
			onPointerMove={(event) => {
				// A press that stays in place, as a double-click's, resizes nothing.
				if (origin.current === null || event.clientX === origin.current) return;
				onDrag(event.clientX - origin.current);
			}}
			onPointerUp={end}
		/>
	);
}
