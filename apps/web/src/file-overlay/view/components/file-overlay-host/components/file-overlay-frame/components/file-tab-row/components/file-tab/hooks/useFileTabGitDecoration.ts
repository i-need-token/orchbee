import { useEffect, useSyncExternalStore } from 'react';

import type { FileOverlayGitDecoration } from '../../../../../../../../../file-overlay-contract';
import { useFileOverlayHostGitDecorations } from '../../../../../../../contexts/file-overlay-host-store';

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** How Git decorates the file at `path`, which it follows while the tab shows; null for none. */
export function useFileTabGitDecoration(path: string | null): FileOverlayGitDecoration | null {
	const decorations = useFileOverlayHostGitDecorations();
	const followed = path === null ? null : decorations;
	useSyncExternalStore(followed?.subscribe ?? subscribeToNothing, () => followed?.version() ?? 0);
	useEffect(() => (path === null ? undefined : followed?.show(path)), [followed, path]);
	return path === null || followed === null ? null : followed.decorationOf(path);
}
