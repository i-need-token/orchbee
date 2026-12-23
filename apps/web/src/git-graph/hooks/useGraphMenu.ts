import { useMemoizedFn } from '@orchbee/foundation/react';
import { useRef, useState, type RefObject } from 'react';

import { useMenuChoice, type MenuChoice } from '../../view-section';
import type { GraphMenuGroup } from '../types/graph-menu';

/** A list's context menu: the list says which one as it hears a request, and its trigger opens it. */
export interface GraphMenu extends MenuChoice {
	/** The menu asked for last, kept while it closes. */
	readonly groups: readonly GraphMenuGroup[];
	/** What the open menu was asked on, for its row to look so; null while none is open. */
	readonly on: string | null;
	readonly onOpenChange: (open: boolean) => void;
	/** The trigger's handler: keeps a request nothing was offered for from opening a menu. */
	readonly onTriggerContextMenu: (event: { readonly preventBaseUIHandler: () => void }) => void;
	/** Sets the menu for the request the list just heard, asked on what `on` names. */
	readonly show: (groups: readonly GraphMenuGroup[], on?: string) => void;
	/** Opens a menu at a point of the window, as a request there would. */
	readonly showAt: (
		groups: readonly GraphMenuGroup[],
		point: { readonly clientX: number; readonly clientY: number },
		on?: string,
	) => void;
	/** The menu's trigger, around the list. */
	readonly trigger: RefObject<HTMLDivElement | null>;
}

/** The menu of a list, which gets the keys back before what was chosen runs. */
export function useGraphMenu(list: RefObject<HTMLElement | null>): GraphMenu {
	const choice = useMenuChoice(list);
	const [groups, setGroups] = useState<readonly GraphMenuGroup[]>([]);
	const [on, setOn] = useState<string | null>(null);
	const asked = useRef<readonly GraphMenuGroup[]>([]);
	const trigger = useRef<HTMLDivElement>(null);
	const show = useMemoizedFn((next: readonly GraphMenuGroup[], row: string | null = null) => {
		asked.current = next;
		setGroups(next);
		setOn(next.length === 0 ? null : row);
	});
	const showAt = useMemoizedFn(
		(
			next: readonly GraphMenuGroup[],
			{ clientX, clientY }: { readonly clientX: number; readonly clientY: number },
			row: string | null = null,
		) => {
			show(next, row);
			// The list itself does not hear it, which would ask for the menu of what lies there.
			trigger.current?.dispatchEvent(
				new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }),
			);
		},
	);
	const onOpenChange = useMemoizedFn((open: boolean) => {
		if (!open) setOn(null);
	});
	const onTriggerContextMenu = useMemoizedFn(
		(event: { readonly preventBaseUIHandler: () => void }) => {
			if (asked.current.length === 0) event.preventBaseUIHandler();
			asked.current = [];
		},
	);
	return { ...choice, groups, on, onOpenChange, onTriggerContextMenu, show, showAt, trigger };
}
