import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

/** The File Bar's landmark, and what its places and its host need of it. */
export interface WorkbenchFileBarSurface {
	/** Attaches the File Bar's landmark, wherever it is mounted. */
	readonly attachElement: (element: HTMLElement | null) => (() => void) | undefined;
	/** The element the landmark mounts in while it docks, opens over the layout or fills the window. */
	readonly element: HTMLElement;
	/** The landmark, or null while the File Bar shows nowhere. */
	readonly elementReference: React.RefObject<HTMLElement | null>;
	/** Whether the keys are inside the File Bar. */
	readonly holdsKeys: () => boolean;
	/** Attaches the place that shows `element`, which brings the keys it had along. */
	readonly standIn: (place: HTMLElement | null) => (() => void) | undefined;
	/** Whether the File Bar left a place with the keys and no place has given them back; asks once. */
	readonly takeKeysLeft: () => boolean;
}

/**
 * The File Bar's landmark as the window moves it. Docked, over the layout and filling the window it
 * stands in one element that moves between those places, so its views stay mounted with what they
 * show, where a landmark of each place's own would start them anew. The browser takes the keys from
 * whatever leaves the document, so the next place returns them to the element that had them.
 */
export function useWorkbenchFileBarSurface(): WorkbenchFileBarSurface {
	const [element] = React.useState<HTMLElement>(() => document.createElement('div'));
	const elementReference = React.useRef<HTMLElement>(null);
	const keysLeft = React.useRef<HTMLElement | null>(null);
	const focusedInside = (): HTMLElement | null => {
		const landmark = elementReference.current;
		const focused = landmark?.ownerDocument.activeElement ?? null;
		return focused instanceof HTMLElement && landmark?.contains(focused) === true ? focused : null;
	};
	// The landmark and its place detach in either order, and only the first of them finds the landmark
	// still in the document, with the keys where they were.
	const noteKeys = (): void => {
		if (elementReference.current?.isConnected === true) keysLeft.current = focusedInside();
	};
	const attachElement = useMemoizedFn((landmark: HTMLElement | null) => {
		elementReference.current = landmark;
		if (landmark === null) return undefined;
		return () => {
			noteKeys();
			elementReference.current = null;
		};
	});
	const standIn = useMemoizedFn((place: HTMLElement | null) => {
		if (place === null) return undefined;
		place.append(element);
		const focused = keysLeft.current;
		if (focused !== null && element.contains(focused)) {
			keysLeft.current = null;
			focused.focus({ preventScroll: true });
		}
		return () => {
			noteKeys();
			element.remove();
		};
	});
	const holdsKeys = useMemoizedFn(() => focusedInside() !== null);
	const takeKeysLeft = useMemoizedFn(() => {
		const left = keysLeft.current !== null;
		keysLeft.current = null;
		return left;
	});
	return { attachElement, element, elementReference, holdsKeys, standIn, takeKeysLeft };
}
