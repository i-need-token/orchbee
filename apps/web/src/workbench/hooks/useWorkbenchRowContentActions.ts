import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchRowContentPlace } from '../types/workbench-panel-file';

/** What a docked Tab row says of its place for the title actions of a file alone in its Tab. */
export interface WorkbenchRowContentPlaceGiver {
	/** The place, as the row shows and goes. */
	readonly attach: (element: HTMLElement | null) => void;
	/** How many buttons the row has room for there. */
	readonly spare: (most: number) => void;
}

/** The places at the ends of the docked Tab rows where a file alone in its Tab draws its title actions. */
interface WorkbenchRowContentActions {
	/** Takes an Area's place from its row: one object for each Area, which stays the same. */
	readonly giver: (terminalContextId: string) => WorkbenchRowContentPlaceGiver;
	/** The rows the file adds to its row's menu; null without any. */
	readonly menuOf: (terminalContextId: string) => React.ReactNode;
	/** An Area's place; null while its row does not show. */
	readonly of: (terminalContextId: string) => WorkbenchRowContentPlace | null;
}

/** `all` with `value` at `key`, or without the key for null. */
function withEntry<Value>(
	all: ReadonlyMap<string, Value>,
	key: string,
	value: Value | null,
): ReadonlyMap<string, Value> {
	const next = new Map(all);
	if (value === null) next.delete(key);
	else next.set(key, value);
	return next;
}

export function useWorkbenchRowContentActions(): WorkbenchRowContentActions {
	const [places, setPlaces] = React.useState<ReadonlyMap<string, WorkbenchRowContentPlace>>(
		() => new Map(),
	);
	const [menus, setMenus] = React.useState<ReadonlyMap<string, React.ReactNode>>(() => new Map());
	const [givers] = React.useState(() => new Map<string, WorkbenchRowContentPlaceGiver>());
	const giver = useMemoizedFn((terminalContextId: string) => {
		const known = givers.get(terminalContextId);
		if (known !== undefined) return known;
		let place: HTMLElement | null = null;
		let room = 0;
		const offerMenu = (rows: React.ReactNode): void =>
			setMenus((before) => withEntry(before, terminalContextId, rows));
		const show = (): void => {
			const next = place === null ? null : { element: place, most: room, offerMenu };
			setPlaces((before) => withEntry(before, terminalContextId, next));
		};
		const created: WorkbenchRowContentPlaceGiver = {
			attach: (element) => {
				place = element;
				show();
			},
			spare: (most) => {
				room = most;
				show();
			},
		};
		givers.set(terminalContextId, created);
		return created;
	});
	return {
		giver,
		menuOf: (terminalContextId) => menus.get(terminalContextId) ?? null,
		of: (terminalContextId) => places.get(terminalContextId) ?? null,
	};
}
