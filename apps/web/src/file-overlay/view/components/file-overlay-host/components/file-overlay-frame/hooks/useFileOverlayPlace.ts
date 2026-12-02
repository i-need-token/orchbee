import { useSyncExternalStore } from 'react';

import type { FileOverlayPlace } from '../../../../../file-overlay-contract';
import { useFileOverlayHostChanges } from '../../../contexts/file-overlay-host-store';

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** Where the shown Workspace's files are, by which tabs name them; null until that is known. */
export function useFileOverlayPlace(): FileOverlayPlace | null {
	const changes = useFileOverlayHostChanges();
	return useSyncExternalStore(
		changes?.subscribe ?? subscribeToNothing,
		() => changes?.place() ?? null,
	);
}
