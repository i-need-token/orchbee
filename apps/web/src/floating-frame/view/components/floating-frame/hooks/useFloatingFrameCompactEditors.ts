import { useEffect, useLayoutEffect, type RefObject } from 'react';

import { codeEditorCompactness } from '../../../../../code-editor';

/**
 * Makes the editors and images of the content picture-in-picture shows compact, and turns them back
 * as the frame opens again, when `shrunk` is null; those that Panels show stay as they are.
 * They change as the browser lays the content out in the frame's new box, when each editor measures
 * its new size, so that each editor takes its new parts along with its new size and draws both
 * once, in the next frame. The new box fades in from fully transparent, which hides the editors'
 * old parts in the frame that first shows it. None is compact once the frame has gone.
 */
export function useFloatingFrameCompactEditors(shrunk: RefObject<HTMLElement | null> | null): void {
	useLayoutEffect(() => {
		const box = shrunk?.current ?? null;
		const before = codeEditorCompactness.box();
		if (box === before) return undefined;
		const observer = new ResizeObserver(() => {
			observer.disconnect();
			codeEditorCompactness.set(box);
		});
		const content = box ?? before;
		// The old content of a frame that has gone is never laid out again.
		if (content === null || !content.isConnected) codeEditorCompactness.set(box);
		else observer.observe(content);
		return () => observer.disconnect();
	}, [shrunk]);
	useEffect(() => () => codeEditorCompactness.set(null), []);
}
