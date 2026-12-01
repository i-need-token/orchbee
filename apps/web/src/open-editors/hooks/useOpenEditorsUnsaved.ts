import { useSyncExternalStore } from 'react';

import { unsavedFileTabs } from '../../file-overlay';
import type { OpenEditorsHost } from '../types/open-editors-host';

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** How many of the Workspace's texts have unsaved edits, as its tabs show them. */
export function useOpenEditorsUnsaved(host: OpenEditorsHost | null): number {
	const state = host?.state ?? null;
	return useSyncExternalStore(state?.subscribe ?? subscribeToNothing, () => {
		const tabs = state?.getState().tabs.tabs ?? [];
		return unsavedFileTabs(
			tabs,
			tabs.map(({ id }) => id),
		).length;
	});
}
