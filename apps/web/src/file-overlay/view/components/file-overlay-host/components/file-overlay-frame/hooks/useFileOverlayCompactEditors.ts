import { useEffect, useLayoutEffect, type RefObject } from 'react';

import { codeEditorCompactness } from '../../../../../../../code-editor';

/**
 * Makes the editors and images of the overlay's `content` compact while picture-in-picture shows
 * them, and turns them back as the overlay opens again; those that Panels show stay as they are.
 * They change as the browser lays `content` out in the frame's new box, when each editor measures
 * its new size, so that each editor takes its new parts along with its new size and draws both
 * once, in the next frame. The new box fades in from fully transparent, which hides the editors'
 * old parts in the frame that first shows it. None is compact once the frame has gone.
 */
export function useFileOverlayCompactEditors(
	compact: boolean,
	contentReference: RefObject<HTMLElement | null>,
): void {
	useLayoutEffect(() => {
		const content = contentReference.current;
		const box = compact ? content : null;
		if (box === codeEditorCompactness.box()) return undefined;
		if (content === null) {
			codeEditorCompactness.set(null);
			return undefined;
		}
		const observer = new ResizeObserver(() => {
			observer.disconnect();
			codeEditorCompactness.set(box);
		});
		observer.observe(content);
		return () => observer.disconnect();
	}, [compact, contentReference]);
	useEffect(() => () => codeEditorCompactness.set(null), []);
}
