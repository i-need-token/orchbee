import { useSyncExternalStore } from 'react';

import type { FileTab } from '../../file-overlay';
import type { OpenEditorsHost } from '../types/open-editors-host';

const NONE: readonly FileTab[] = [];

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** The tabs the list shows. */
export function useOpenEditorsTabs(host: OpenEditorsHost | null): readonly FileTab[] {
	const state = host?.state ?? null;
	return useSyncExternalStore(
		state?.subscribe ?? subscribeToNothing,
		() => state?.getState().tabs.tabs ?? NONE,
	);
}
