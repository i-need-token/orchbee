import { useEffect, useLayoutEffect, type RefObject } from 'react';

import { codeEditorCompactness } from '../../../../../../../code-editor';

/**
 * Makes the page's editors and images compact while picture-in-picture shows them, and turns them
 * back as the overlay opens again. The page changes as the browser lays `content` out in the frame's
 * new box, when each editor measures its new size, so that each editor takes its new parts along
 * with its new size and draws both once, in the next frame. The new box fades in from fully
 * transparent, which hides the editors' old parts in the frame that first shows it. The page is no
 * longer compact once the frame has gone.
 */
export function useFileOverlayCompactEditors(
	compact: boolean,
	contentReference: RefObject<HTMLElement | null>,
): void {
	useLayoutEffect(() => {
		const content = contentReference.current;
		if (compact === codeEditorCompactness.isCompact()) return undefined;
		if (content === null) {
			codeEditorCompactness.set(compact);
			return undefined;
		}
		const observer = new ResizeObserver(() => {
			observer.disconnect();
			codeEditorCompactness.set(compact);
		});
		observer.observe(content);
		return () => observer.disconnect();
	}, [compact, contentReference]);
	useEffect(() => () => codeEditorCompactness.set(false), []);
}
