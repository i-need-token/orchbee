import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchRowContentPlace } from '../types/workbench-panel-file';

/** The places at the ends of the docked Tab rows where a file alone in its Tab draws its title actions. */
interface WorkbenchRowContentActions {
	/** Takes an Area's place as its row shows and goes: one function for each Area, which stays the same. */
	readonly attach: (terminalContextId: string) => (element: HTMLElement | null) => void;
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
	const [attachments] = React.useState(
		() => new Map<string, (element: HTMLElement | null) => void>(),
	);
	const attach = useMemoizedFn((terminalContextId: string) => {
		const known = attachments.get(terminalContextId);
		if (known !== undefined) return known;
		const offerMenu = (rows: React.ReactNode): void =>
			setMenus((before) => withEntry(before, terminalContextId, rows));
		const take = (element: HTMLElement | null): void =>
			setPlaces((before) =>
				withEntry(before, terminalContextId, element === null ? null : { element, offerMenu }),
			);
		attachments.set(terminalContextId, take);
		return take;
	});
	return {
		attach,
		menuOf: (terminalContextId) => menus.get(terminalContextId) ?? null,
		of: (terminalContextId) => places.get(terminalContextId) ?? null,
	};
}
