import { useMemoizedFn } from '@orchbee/foundation/react';
import { useRef, useState, type RefObject } from 'react';

import type { VirtualTreeContextMenuEvent } from '../types/virtual-tree-events';
import type { VirtualTreeMenuGroup, VirtualTreeMenuItem } from '../types/virtual-tree-menu';

/** What the menu's trigger does with the request it hears after the tree. */
interface TriggerRequest {
	/** Keeps the menu closed. */
	readonly preventBaseUIHandler: () => void;
	readonly stopPropagation: () => void;
}

/** A tree's context menu, as `VirtualTreeMenu` shows it around the tree. */
export interface VirtualTreeMenuState<K, T> {
	/** Keeps a chosen row, which runs as the closed menu hands the keys back to the tree. */
	readonly choose: (item: VirtualTreeMenuItem) => void;
	readonly finalFocus: () => HTMLElement | false;
	/** The menu the last request asked for, kept while it closes. */
	readonly groups: readonly VirtualTreeMenuGroup[];
	/** The tree's handler, which hears a request before the menu's trigger does. */
	readonly onTreeContextMenu: (event: VirtualTreeContextMenuEvent<K, T>) => void;
	/**
	 * The trigger's handler: keeps a request whose menu is empty from opening it, and leaves one the
	 * tree did not hear, which a text field in a row keeps, to the platform.
	 */
	readonly onTriggerContextMenu: (request: TriggerRequest) => void;
}

/**
 * A tree's context menu, which `build` makes for each request as it arrives; an empty one does not
 * open. VS Code hides its menu and gives the keys back to the tree before the chosen command runs,
 * so the command acts on the tree as the person left it and a command that moves the keys, such as
 * the Explorer's Open to the Side, keeps them where it moved them.
 */
export function useVirtualTreeMenu<K, T>(
	treeReference: RefObject<HTMLElement | null>,
	build: (event: VirtualTreeContextMenuEvent<K, T>) => readonly VirtualTreeMenuGroup[],
): VirtualTreeMenuState<K, T> {
	const [groups, setGroups] = useState<readonly VirtualTreeMenuGroup[]>([]);
	const asked = useRef<readonly VirtualTreeMenuGroup[] | null>(null);
	const chosen = useRef<VirtualTreeMenuItem | null>(null);
	const onTreeContextMenu = useMemoizedFn((event: VirtualTreeContextMenuEvent<K, T>) => {
		const next = build(event);
		asked.current = next;
		chosen.current = null;
		setGroups(next);
	});
	const onTriggerContextMenu = useMemoizedFn((request: TriggerRequest) => {
		const next = asked.current;
		asked.current = null;
		if (next === null || next.length === 0) request.preventBaseUIHandler();
		// Base UI suppresses the platform's menu from the document, for whatever lies in the trigger.
		if (next === null) request.stopPropagation();
	});
	const choose = useMemoizedFn((item: VirtualTreeMenuItem) => {
		chosen.current = item;
	});
	// Base UI asks where the keys go as the closed menu leaves the document, after the focus it holds
	// while open could take them back from a chosen command.
	const finalFocus = useMemoizedFn((): HTMLElement | false => {
		const item = chosen.current;
		chosen.current = null;
		const tree = treeReference.current;
		// A tree that left the document or lies in a hidden view cannot take the keys.
		const taking =
			tree !== null && tree.isConnected && tree.closest('[hidden]') === null ? tree : null;
		if (item === null) {
			if (taking === null) return false;
			const { activeElement, body } = taking.ownerDocument;
			// A press outside has placed the keys already; Base UI would take them back.
			const placed =
				activeElement !== null &&
				activeElement !== body &&
				activeElement.closest('[role="menu"]') === null;
			return placed ? false : taking;
		}
		taking?.focus({ preventScroll: true });
		item.run();
		return false;
	});
	return { choose, finalFocus, groups, onTreeContextMenu, onTriggerContextMenu };
}
