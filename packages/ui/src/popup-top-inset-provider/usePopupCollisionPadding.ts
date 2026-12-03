import { useContext, useMemo } from 'react';

import { PopupTopInsetContext } from './contexts/popup-top-inset-context';

/** Base UI's own collision padding, which every edge keeps. */
const EDGE_PADDING = 5;

type PopupCollisionPadding =
	| number
	| {
			readonly bottom: number;
			readonly left: number;
			readonly right: number;
			readonly top: number;
	  };

/** The collision padding of a popup the primitives position under `PopupTopInsetProvider`. */
export function usePopupCollisionPadding(): PopupCollisionPadding {
	const top = useContext(PopupTopInsetContext);
	return useMemo(
		() =>
			top === 0
				? EDGE_PADDING
				: {
						bottom: EDGE_PADDING,
						left: EDGE_PADDING,
						right: EDGE_PADDING,
						top: top + EDGE_PADDING,
					},
		[top],
	);
}
