import { useSyncExternalStore } from 'react';

/** The pointer that cannot hover, as a finger on a touch screen. */
const HOVERLESS = '(hover: none)';

function subscribe(listener: () => void): () => void {
	const media = globalThis.matchMedia(HOVERLESS);
	media.addEventListener('change', listener);
	return () => media.removeEventListener('change', listener);
}

function hoverless(): boolean {
	return globalThis.matchMedia(HOVERLESS).matches;
}

/**
 * Whether the device's main pointer cannot hover, as on a touch screen, following it as it
 * changes.
 */
export function useHoverless(): boolean {
	return useSyncExternalStore(subscribe, hoverless, () => false);
}
