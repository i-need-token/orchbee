import { useEffect, useState } from 'react';

import type { MarkdownPreviewText } from '../../../markdown-preview-ports';

/** How long VS Code's preview gathers changes before it shows them. */
const UPDATE_MILLISECONDS = 300;

/** The text as the preview shows it: at once as it first shows, and then at most every 300 ms. */
export function useMarkdownPreviewText(text: MarkdownPreviewText): string {
	const [shown, setShown] = useState(() => text.get());
	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const update = (): void => {
			timer = undefined;
			setShown(text.get());
		};
		const unsubscribe = text.subscribe(() => {
			timer ??= setTimeout(update, UPDATE_MILLISECONDS);
		});
		update();
		return () => {
			unsubscribe();
			clearTimeout(timer);
		};
	}, [text]);
	return shown;
}
