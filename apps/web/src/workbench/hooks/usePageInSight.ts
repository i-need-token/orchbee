import * as React from 'react';

function followVisibility(listener: () => void): () => void {
	document.addEventListener('visibilitychange', listener);
	return () => document.removeEventListener('visibilitychange', listener);
}

/** Whether the person can see the page: its Panel shows it, in a window that is not out of sight. */
export function usePageInSight(shown: boolean): boolean {
	const visible = React.useSyncExternalStore(
		followVisibility,
		() => document.visibilityState === 'visible',
	);
	return shown && visible;
}
