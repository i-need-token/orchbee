import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * How tall the files in `content` are, in CSS pixels, from their top to the end of the last one's
 * changes, and at their tallest since the window opened: so it opens as tall as they need, grows as a
 * turn under way changes more, and keeps its place under the pointer as files are folded.
 */
export function useContentHeight(content: RefObject<HTMLElement | null>): number {
	const [height, setHeight] = useState(0);
	/** Whether the files' first changes have been read, which until then take about the room they will. */
	const read = useRef(false);
	useLayoutEffect(() => {
		const files = content.current;
		if (files === null) return undefined;
		const measure = (): void => {
			// The last file may be given more room than it needs, below its last part.
			const end = files.lastElementChild?.lastElementChild;
			if (!(end instanceof HTMLElement)) return;
			const now = end.offsetTop + end.offsetHeight - files.offsetTop;
			const grows = read.current;
			setHeight((known) => (grows ? Math.max(known, now) : now));
			read.current ||= files.querySelector('[data-reading]') === null;
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(files);
		return () => observer.disconnect();
	}, [content]);
	return height;
}
