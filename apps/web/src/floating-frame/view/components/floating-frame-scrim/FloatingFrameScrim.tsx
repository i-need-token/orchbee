import * as React from 'react';

import type { FloatingFrameCover } from '../../../model';
import styles from './FloatingFrameScrim.module.css';

interface FloatingFrameScrimProps {
	readonly cover: FloatingFrameCover;
	/** Whether a drag over it would drop on what it covers, which lights it up. */
	readonly dropLit?: boolean;
	/** Whether it is out of the way: it fades there and back, and takes no pointer meanwhile. */
	readonly hidden?: boolean;
	readonly reference?: React.Ref<HTMLDivElement>;
	readonly slot: string;
	readonly onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
}

/**
 * What dims the layout under a frame that opened over it, and takes the pointer there. A File Bar
 * docked among the Areas stays clear, to the eye and to the pointer.
 */
export function FloatingFrameScrim({
	cover,
	dropLit = false,
	hidden = false,
	reference,
	slot,
	onPointerDown,
}: FloatingFrameScrimProps): React.ReactNode {
	const gap = cover.gap ?? { height: 0, left: cover.left, top: cover.top, width: 0 };
	// A File Bar right under the 36px row keeps the 1px line above it clear too.
	const gapStart = gap.top > cover.top ? gap.top - cover.top : -1;
	return (
		<div
			aria-hidden='true'
			className={styles['scrim']}
			data-drop-target={dropLit || undefined}
			data-gap={cover.gap === null ? undefined : ''}
			data-hidden={hidden ? '' : undefined}
			data-slot={slot}
			ref={reference}
			style={
				{
					'--ob-comp-floating-frame-cover-block-size': `${cover.height}px`,
					'--ob-comp-floating-frame-cover-block-start': `${cover.top}px`,
					'--ob-comp-floating-frame-cover-inline-size': `${cover.width}px`,
					'--ob-comp-floating-frame-cover-inline-start': `${cover.left}px`,
					'--ob-comp-floating-frame-gap-block-end': `${gap.top + gap.height - cover.top}px`,
					'--ob-comp-floating-frame-gap-block-start': `${gapStart}px`,
					'--ob-comp-floating-frame-gap-inline-end': `${gap.left + gap.width - cover.left}px`,
					'--ob-comp-floating-frame-gap-inline-start': `${gap.left - cover.left}px`,
					'--ob-comp-floating-frame-line-inline-size': `${cover.line.width}px`,
					'--ob-comp-floating-frame-line-inline-start': `${cover.line.left - cover.left}px`,
				} satisfies React.CSSProperties
			}
			onPointerDown={onPointerDown}
		/>
	);
}
