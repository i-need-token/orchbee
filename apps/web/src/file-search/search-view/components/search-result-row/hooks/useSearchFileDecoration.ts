import { useEffect, useSyncExternalStore } from 'react';

import type {
	FileOverlayGitDecoration,
	FileOverlayGitDecorations,
} from '../../../../../file-overlay';

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** How Git decorates the file at `path`, which it follows while the row shows; null for none. */
export function useSearchFileDecoration(
	decorations: FileOverlayGitDecorations | null,
	path: string,
): FileOverlayGitDecoration | null {
	useSyncExternalStore(
		decorations?.subscribe ?? subscribeToNothing,
		() => decorations?.version() ?? 0,
	);
	useEffect(() => decorations?.show(path), [decorations, path]);
	return decorations?.decorationOf(path) ?? null;
}
