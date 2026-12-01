import { useEffect, useSyncExternalStore } from 'react';

import type { FileOverlayGitDecoration, FileOverlayGitDecorations } from './file-overlay-contract';

function subscribeToNothing(): () => void {
	return () => undefined;
}

/**
 * How Git decorates the file at `path`, which it follows while what asks shows; null for no path and
 * without decorations.
 */
export function useFileGitDecoration(
	decorations: FileOverlayGitDecorations | null,
	path: string | null,
): FileOverlayGitDecoration | null {
	const followed = path === null ? null : decorations;
	useSyncExternalStore(followed?.subscribe ?? subscribeToNothing, () => followed?.version() ?? 0);
	useEffect(() => (path === null ? undefined : followed?.show(path)), [followed, path]);
	return path === null || followed === null ? null : followed.decorationOf(path);
}
