import * as React from 'react';

import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { resolveWorkbenchFileBarFromTarget } from '../utils/workbench-focus-dom';

/**
 * Whether the keys are in the File Bar, as this window shows it: the last element to take the focus
 * inside the Workbench's root stands in `fileBar`, the File Bar's landmark as it shows now. This is
 * the window's own view of the keys, beside the Area of Tabs they act on, which stays that Area's
 * while they are in the File Bar.
 *
 * What takes the focus outside the root changes nothing: a menu or a dialog opened from the File Bar
 * leaves the keys there while it shows, and so does the window as it loses the focus. A button the
 * mouse presses takes them only as the press ends, when a button of the window's frame or of a Tab
 * row hands them back to where they were, so a press that leaves them in place changes nothing on
 * the way. A web page takes them as it takes the keyboard, which no element of the document shows.
 * A File Bar that is gone holds none, and one that shows anew holds none until something in it takes
 * the focus.
 */
export function useWorkbenchFileBarKeys(
	rootReference: React.RefObject<HTMLElement | null>,
	fileBar: HTMLElement | null,
	pages: Pick<WorkbenchWebPages, 'listen'> | undefined,
): boolean {
	/** The File Bar's landmark that holds what last took the focus in the root; null outside one. */
	const [holder, setHolder] = React.useState<Element | null>(null);
	React.useEffect(() => {
		const root = rootReference.current;
		const view = root?.ownerDocument.defaultView ?? null;
		if (root === null || view === null) return undefined;
		const { ownerDocument } = root;
		/** The button a mouse press stands on, until the press ends. */
		let pressed: Element | null = null;
		const follow = (target: EventTarget | null): void => {
			if (!(target instanceof Node) || !root.contains(target)) return;
			if (pressed?.contains(target) === true) return;
			setHolder(resolveWorkbenchFileBarFromTarget(target));
		};
		const onFocusIn = (event: FocusEvent): void => follow(event.target);
		const begin = (event: PointerEvent): void => {
			const { target } = event;
			// A finger's press moves the focus only once it has ended.
			pressed =
				event.button === 0 && event.pointerType !== 'touch' && target instanceof Element
					? target.closest('button')
					: null;
		};
		const end = (): void => {
			if (pressed === null) return;
			pressed = null;
			follow(ownerDocument.activeElement);
		};
		// What had the focus before the Workbench heard of it.
		follow(ownerDocument.activeElement);
		root.addEventListener('focusin', onFocusIn, true);
		view.addEventListener('pointerdown', begin, true);
		view.addEventListener('pointerup', end, true);
		view.addEventListener('pointercancel', end, true);
		return () => {
			root.removeEventListener('focusin', onFocusIn, true);
			view.removeEventListener('pointerdown', begin, true);
			view.removeEventListener('pointerup', end, true);
			view.removeEventListener('pointercancel', end, true);
		};
	}, [rootReference]);
	React.useEffect(() => {
		if (pages === undefined) return undefined;
		return pages.listen((event) => {
			if (event.kind === 'focused') setHolder(null);
		});
	}, [pages]);
	return holder !== null && holder === fileBar;
}
