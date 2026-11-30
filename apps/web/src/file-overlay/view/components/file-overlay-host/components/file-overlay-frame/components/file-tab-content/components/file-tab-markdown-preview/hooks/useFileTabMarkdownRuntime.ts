import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useState } from 'react';

import { loadMarkdownPreview } from '../../../../../../../../../../../markdown-preview';

/** The Markdown preview's chunk as the content area waits for it. */
type FileTabMarkdownLoad =
	| { readonly kind: 'failed' }
	| { readonly kind: 'loading' }
	| { readonly kind: 'ready'; readonly runtime: Awaited<ReturnType<typeof loadMarkdownPreview>> };

interface FileTabMarkdownRuntime {
	readonly load: FileTabMarkdownLoad;
	/** Loads the preview again after its chunk failed to load. */
	readonly retry: () => void;
}

const LOADING: FileTabMarkdownLoad = { kind: 'loading' };
const FAILED: FileTabMarkdownLoad = { kind: 'failed' };

/** Loads the Markdown preview as a tab first shows one. */
export function useFileTabMarkdownRuntime(): FileTabMarkdownRuntime {
	const [load, setLoad] = useState<FileTabMarkdownLoad>(LOADING);
	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		let current = true;
		void loadMarkdownPreview().then(
			(runtime) => {
				if (current) setLoad({ kind: 'ready', runtime });
			},
			() => {
				if (current) setLoad(FAILED);
			},
		);
		return () => {
			current = false;
		};
	}, [attempt]);
	const retry = useMemoizedFn(() => {
		setLoad(LOADING);
		setAttempt((count) => count + 1);
	});
	return { load, retry };
}
