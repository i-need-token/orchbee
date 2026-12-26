import * as React from 'react';

import type { FloatingFrameCover } from '../../../model';
import styles from './FloatingFrameScrim.module.css';

interface FloatingFrameScrimProps {
	readonly cover: FloatingFrameCover;
	readonly slot: string;
	readonly onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
}

/**
 * What dims the layout under the Peek, which opens over it, and takes the pointer there. A File Bar
 * docked among the Areas stays clear, to the eye and to the pointer. A floating frame has no scrim:
 * the layout beside it stays as it is.
 */
export function FloatingFrameScrim({
	cover,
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
			data-gap={cover.gap === null ? undefined : ''}
			data-slot={slot}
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
