import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FloatingFrameMode } from '../../../../model';

/** A frame on its way out of picture-in-picture, or into it. */
type FloatingFrameMotion = 'grow' | 'shrink';

interface FloatingFrameShown {
	readonly frameId: string;
	readonly kind: FloatingFrameMode['kind'];
	readonly motion: FloatingFrameMotion | null;
}

/**
 * How the frame `frameId` comes to the box it shows at: from the large frame's to
 * picture-in-picture's or back, until `end` says that it stands there; null for a frame that opens,
 * and for one that shows in another's place.
 */
export function useFloatingFrameMotion(
	frameId: string,
	kind: FloatingFrameMode['kind'],
): { readonly end: () => void; readonly motion: FloatingFrameMotion | null } {
	const [shown, setShown] = React.useState<FloatingFrameShown>({ frameId, kind, motion: null });
	if (shown.frameId !== frameId || shown.kind !== kind) {
		const turns = shown.frameId === frameId && shown.kind !== 'closed' && kind !== 'closed';
		setShown({ frameId, kind, motion: turns ? (kind === 'pip' ? 'shrink' : 'grow') : null });
	}
	const end = useMemoizedFn(() => {
		setShown((current) => (current.motion === null ? current : { ...current, motion: null }));
	});
	return { end, motion: shown.motion };
}
