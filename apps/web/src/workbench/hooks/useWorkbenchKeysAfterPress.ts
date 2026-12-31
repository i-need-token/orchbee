import * as React from 'react';

import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import {
	hasWorkbenchExclusiveFocusSurface,
	isWorkbenchTabRowTarget,
	resolveWorkbenchFocusRegionFromTarget,
	resolveWorkbenchTabRowFocus,
} from '../utils/workbench-focus-dom';

/** What a mouse press moved the keys from, and where it landed. */
interface Press {
	/** The Area whose Tab row was pressed on a Tab, and that Tab, or on its blank part. */
	readonly row: { readonly tabId: string | null; readonly terminalContextId: string } | null;
	readonly before: Element | null;
	/** Whether it landed in the window's root rather than over it, as beside an open menu. */
	readonly inside: boolean;
	readonly pointerId: number;
	readonly target: Element;
}

/** Whether the keys are nowhere, where nothing typed would show. */
function keysNowhere(ownerDocument: Document): boolean {
	const { activeElement } = ownerDocument;
	return activeElement === null || activeElement === ownerDocument.body;
}

/**
 * Whether `control` shows a menu of its own. It opens as the press begins and takes the keys a moment
 * later; taken back in between, they would close it.
 */
function showsMenu(control: Element): boolean {
	return control.closest('[aria-haspopup="menu"][aria-expanded="true"]') !== null;
}

/**
 * Keeps the keys with what the person works in while the mouse presses something that has no use for
 * them. The browser moves them to a pressed control, or nowhere from a blank part of the window, and
 * what is typed next would be lost. So as the press ends, a Tab its Area shows already and the blank
 * part of a Tab row give them to what that Area shows, and a control of no region, as a column's
 * toggle, a button of a Tab row, as the floating window's Expand, and a blank place leave them where
 * they were, unless the button opened a menu. A press beside an open menu closes it, and may then take
 * away the keys the menu has just given back; they go to what the Area shows. A press that selected
 * text keeps its selection, and a finger's press raises no keyboard.
 */
export function useWorkbenchKeysAfterPress(
	runtime: WorkbenchProjectWorkspaceRuntime,
	rootReference: React.RefObject<HTMLElement | null>,
	giveAreaKeys: () => void,
): void {
	React.useEffect(() => {
		const root = rootReference.current;
		const view = root?.ownerDocument.defaultView ?? null;
		if (root === null || view === null) return undefined;
		const { ownerDocument } = root;
		let press: Press | null = null;
		const begin = (event: PointerEvent): void => {
			press = null;
			const { target } = event;
			if (event.button !== 0 || !event.isPrimary || event.pointerType === 'touch') return;
			if (!(target instanceof Element)) return;
			const inside = root.contains(target);
			const choosesSeveral = event.ctrlKey || event.metaKey || event.shiftKey;
			const onControl = target.closest('button, input') !== null;
			press = {
				before: inside ? ownerDocument.activeElement : null,
				inside,
				pointerId: event.pointerId,
				row: choosesSeveral || onControl ? null : resolveWorkbenchTabRowFocus(target),
				target,
			};
		};
		const end = (event: PointerEvent): void => {
			const ended = press;
			if (ended === null || ended.pointerId !== event.pointerId) return;
			press = null;
			const { before, inside, row, target } = ended;
			if (row !== null) {
				const tabs = runtime.getTerminalContext(row.terminalContextId)?.tabModel.getSnapshot();
				// Another Tab hands the keys over by itself, once it shows.
				if (row.tabId === null || row.tabId === tabs?.activeTabId) giveAreaKeys();
				return;
			}
			const { activeElement } = ownerDocument;
			const onButton =
				inside &&
				activeElement !== null &&
				activeElement.contains(target) &&
				activeElement.closest('button') !== null;
			const onFrame =
				onButton &&
				((resolveWorkbenchFocusRegionFromTarget(activeElement) === null &&
					!showsMenu(activeElement)) ||
					(isWorkbenchTabRowTarget(activeElement) &&
						!hasWorkbenchExclusiveFocusSurface(ownerDocument)));
			if (!onFrame && !keysNowhere(ownerDocument)) return;
			if (ownerDocument.getSelection()?.isCollapsed === false) return;
			if (before instanceof HTMLElement && before !== activeElement && before.isConnected) {
				before.focus({ preventScroll: true });
				if (ownerDocument.activeElement === before) return;
			}
			giveAreaKeys();
		};
		const drop = (): void => {
			press = null;
		};
		view.addEventListener('pointerdown', begin, true);
		view.addEventListener('pointerup', end, true);
		view.addEventListener('pointercancel', drop, true);
		return () => {
			view.removeEventListener('pointerdown', begin, true);
			view.removeEventListener('pointerup', end, true);
			view.removeEventListener('pointercancel', drop, true);
		};
	}, [giveAreaKeys, rootReference, runtime]);
}
