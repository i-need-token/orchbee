import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FloatingFrameBox, FloatingFrameMode } from '../../../../model';

/** A frame on its way out of picture-in-picture, into it, or in it from one place to another. */
type FloatingFrameMotion = 'glide' | 'grow' | 'shrink';

interface FloatingFrameShown {
	readonly frameId: string;
	readonly glideFrom: FloatingFrameBox | null;
	readonly kind: FloatingFrameMode['kind'];
	readonly motion: FloatingFrameMotion | null;
}

function motionTo(
	before: FloatingFrameShown,
	{ frameId, glideFrom, kind }: Omit<FloatingFrameShown, 'motion'>,
): FloatingFrameMotion | null {
	if (before.frameId !== frameId || before.kind === 'closed' || kind === 'closed') return null;
	if (before.kind !== kind) return kind === 'pip' ? 'shrink' : 'grow';
	return kind === 'pip' && glideFrom !== null ? 'glide' : null;
}

/**
 * How the frame `frameId` comes to the box it shows at: from the large frame's to
 * picture-in-picture's or back, or as picture-in-picture from each new `glideFrom`, until `end` says
 * that it stands there; null for a frame that opens, and for one that shows in another's place.
 */
export function useFloatingFrameMotion(
	frameId: string,
	kind: FloatingFrameMode['kind'],
	glideFrom: FloatingFrameBox | null,
): { readonly end: () => void; readonly motion: FloatingFrameMotion | null } {
	const [shown, setShown] = React.useState<FloatingFrameShown>({
		frameId,
		glideFrom,
		kind,
		motion: null,
	});
	if (shown.frameId !== frameId || shown.kind !== kind || shown.glideFrom !== glideFrom) {
		const next = { frameId, glideFrom, kind };
		setShown({ ...next, motion: motionTo(shown, next) });
	}
	const end = useMemoizedFn(() => {
		setShown((current) => (current.motion === null ? current : { ...current, motion: null }));
	});
	return { end, motion: shown.motion };
}
