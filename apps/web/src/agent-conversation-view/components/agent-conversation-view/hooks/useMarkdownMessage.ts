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

/** The chunk once a view has loaded it, which the views after it draw with from their first frame. */
let loaded: MarkdownMessageState | null = null;

/**
 * Loads the Markdown chunk, which the file overlay's preview shares, as the first view shows. The
 * view waits for it, so that no message shows as plain text first and changes height as it loads.
 */
export function useMarkdownMessage(): MarkdownMessageState {
	const [state, setState] = useState<MarkdownMessageState>(() => loaded ?? LOADING);
	useEffect(() => {
		let current = true;
		if (loaded !== null) {
			setState(loaded);
			return undefined;
		}
		loadMarkdownPreview().then(
			(runtime) => {
				loaded ??= { component: runtime.MarkdownMessage, kind: 'loaded' };
				if (current) setState(loaded);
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
