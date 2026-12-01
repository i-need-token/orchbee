import { useEffect, useState, type RefObject } from 'react';

/**
 * Whether Alt is held with the pointer over the tab. The pointer's own events tell as well as the
 * keys, as a key released in another window is never heard, and the window's loss of focus ends it.
 */
export function useAltOverFileTab(tabReference: RefObject<HTMLElement | null>): boolean {
	const [held, setHeld] = useState(false);
	useEffect(() => {
		const tab = tabReference.current;
		const view = tab?.ownerDocument.defaultView;
		if (tab === null || view === null || view === undefined) return undefined;
		let listening: AbortController | null = null;
		const leave = (): void => {
			listening?.abort();
			listening = null;
			setHeld(false);
		};
		const onKey = (event: KeyboardEvent): void => setHeld(event.altKey);
		const onPointer = (event: PointerEvent): void => {
			setHeld(event.altKey);
			if (listening !== null) return;
			listening = new AbortController();
			const { signal } = listening;
			view.addEventListener('keydown', onKey, { capture: true, signal });
			view.addEventListener('keyup', onKey, { capture: true, signal });
			view.addEventListener('blur', leave, { signal });
		};
		tab.addEventListener('pointermove', onPointer);
		tab.addEventListener('pointerdown', onPointer, true);
		tab.addEventListener('pointerleave', leave);
		return () => {
			tab.removeEventListener('pointermove', onPointer);
			tab.removeEventListener('pointerdown', onPointer, true);
			tab.removeEventListener('pointerleave', leave);
			listening?.abort();
		};
	}, [tabReference]);
	return held;
}
