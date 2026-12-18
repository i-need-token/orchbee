import * as React from 'react';

/**
 * Below this width the header folds the ways to another conversation into its menu, as the
 * conversation's own header folded its actions below 24rem, so the title keeps room beside the
 * Conversation | Terminal switch.
 */
const NARROW_HEADER_PX = 384;

/**
 * Whether the header is narrower than the conversation's ways leave room for, as the browser lays it
 * out; watched only while `watched`, and false until the first layout.
 */
export function useNarrowHeader(
	header: React.RefObject<HTMLElement | null>,
	watched: boolean,
): boolean {
	const [narrow, setNarrow] = React.useState(false);
	React.useLayoutEffect(() => {
		const element = header.current;
		const ownerWindow = element?.ownerDocument.defaultView;
		if (!watched || element === null || element === undefined || !ownerWindow) return undefined;
		const observer = new ownerWindow.ResizeObserver((entries) => {
			const size = entries.at(-1)?.contentRect;
			if (size !== undefined) setNarrow(size.width < NARROW_HEADER_PX);
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, [header, watched]);
	return watched && narrow;
}
