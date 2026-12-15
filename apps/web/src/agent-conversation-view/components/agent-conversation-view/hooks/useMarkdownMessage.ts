import { useEffect, useState } from 'react';

import { loadMarkdownPreview } from '../../../../markdown-preview';

/** The component that shows one message's Markdown, from the Markdown chunk. */
export type MarkdownMessageComponent = Awaited<
	ReturnType<typeof loadMarkdownPreview>
>['MarkdownMessage'];

/** Where loading the Markdown chunk stands. */
export type MarkdownMessageState =
	| { readonly kind: 'failed' }
	| { readonly kind: 'loaded'; readonly component: MarkdownMessageComponent }
	| { readonly kind: 'loading' };

const LOADING: MarkdownMessageState = { kind: 'loading' };

/**
 * Loads the Markdown chunk, which the file overlay's preview shares, as the view first shows. The
 * view waits for it, so that no message shows as plain text first and changes height as it loads.
 */
export function useMarkdownMessage(): MarkdownMessageState {
	const [state, setState] = useState<MarkdownMessageState>(LOADING);
	useEffect(() => {
		let current = true;
		loadMarkdownPreview().then(
			(runtime) => {
				if (current) setState({ component: runtime.MarkdownMessage, kind: 'loaded' });
			},
			() => {
				if (current) setState({ kind: 'failed' });
			},
		);
		return () => {
			current = false;
		};
	}, []);
	return state;
}
