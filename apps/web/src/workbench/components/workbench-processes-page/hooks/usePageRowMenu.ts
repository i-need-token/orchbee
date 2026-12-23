import type { ActionInvocationSource } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { VirtualTreeContextMenuEvent } from '../../../../virtual-tree';
import type { WorkbenchActionMenuEntry } from '../../../types/workbench-action-menu';
import type { RowCommands } from '../model/rowCommand';

/** What the menu's trigger does with the request it hears after the list. */
interface TriggerRequest {
	/** Keeps the menu closed. */
	readonly preventBaseUIHandler: () => void;
	readonly stopPropagation: () => void;
}

/** The menus of a list's rows: the one a right-click opens, and the one behind a row's `⋯`. */
export interface PageRowMenu<Item> {
	/** What the last right-click asked for, kept while its menu closes. */
	readonly contextEntries: readonly WorkbenchActionMenuEntry[];
	/** What `⋯` of a row opens. */
	readonly entriesOf: (item: Item) => readonly WorkbenchActionMenuEntry[];
	readonly finalFocus: () => HTMLElement | false;
	/** The list's handler, which hears a request before the menu's trigger does. */
	readonly onListContextMenu: (event: VirtualTreeContextMenuEvent<string, Item>) => void;
	readonly onTriggerContextMenu: (request: TriggerRequest) => void;
}

/**
 * Both menus of a list's rows from one order of commands. A chosen command runs once its menu is gone
 * and the list has the keyboard again, so that a question it asks gives the keyboard back to the list.
 */
export function usePageRowMenu<Item>(
	treeReference: React.RefObject<HTMLElement | null>,
	commandsOf: (item: Item) => RowCommands,
): PageRowMenu<Item> {
	const [contextEntries, setContextEntries] = React.useState<readonly WorkbenchActionMenuEntry[]>(
		[],
	);
	const asked = React.useRef<readonly WorkbenchActionMenuEntry[] | null>(null);
	const chosen = React.useRef<(() => void) | null>(null);
	const entries = (
		item: Item,
		source: ActionInvocationSource,
	): readonly WorkbenchActionMenuEntry[] =>
		commandsOf(item)
			.groups.filter((group) => group.length > 0)
			.flatMap((group, index) => [
				...(index === 0 ? [] : [{ id: `separator ${index}`, kind: 'separator' } as const]),
				...group.map(
					({ destructive = false, disabled, icon, id, label, run }) =>
						({
							destructive,
							disabled,
							icon,
							id,
							kind: 'command',
							label,
							onSelect: () => {
								chosen.current = () => run(source);
							},
						}) as const,
				),
			]);
	const entriesOf = useMemoizedFn((item: Item) => entries(item, 'menu'));
	const onListContextMenu = useMemoizedFn(
		({ row }: VirtualTreeContextMenuEvent<string, Item>): void => {
			const next = row === null ? [] : entries(row.element, 'context-menu');
			asked.current = next;
			chosen.current = null;
			setContextEntries(next);
		},
	);
	const onTriggerContextMenu = useMemoizedFn((request: TriggerRequest): void => {
		const next = asked.current;
		asked.current = null;
		if (next === null || next.length === 0) request.preventBaseUIHandler();
		// Base UI suppresses the platform's menu from the document, for whatever lies in the trigger.
		if (next === null) request.stopPropagation();
	});
	const finalFocus = useMemoizedFn((): HTMLElement | false => {
		const run = chosen.current;
		chosen.current = null;
		const tree = treeReference.current;
		// A list that left the document or lies in a hidden view cannot take the keys.
		const taking =
			tree !== null && tree.isConnected && tree.closest('[hidden]') === null ? tree : null;
		if (run !== null) {
			taking?.focus({ preventScroll: true });
			run();
			return false;
		}
		if (taking === null) return false;
		const { activeElement, body } = taking.ownerDocument;
		// A press outside has placed the keys already; Base UI would take them back.
		const placed =
			activeElement !== null &&
			activeElement !== body &&
			activeElement.closest('[role="menu"]') === null;
		return placed ? false : taking;
	});
	return { contextEntries, entriesOf, finalFocus, onListContextMenu, onTriggerContextMenu };
}
