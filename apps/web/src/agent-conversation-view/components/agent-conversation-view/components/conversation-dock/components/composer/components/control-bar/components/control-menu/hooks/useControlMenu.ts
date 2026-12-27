import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useRef, useState } from 'react';

import type { ControlListActions, ShownControl } from '../../../types/shown-control';

/** What a control's menu lists. */
interface ControlMenuContent {
	/** Why the Agent did not open its list of the values, where it did not. */
	readonly refusal: { readonly reason: string | null } | null;
	readonly shown: ShownControl;
}

interface ControlMenu {
	readonly open: boolean;
	/** As the control stands now, and for a menu that closes as it stood last while it was open. */
	readonly content: ControlMenuContent;
	/** The menu opens or closes, and why, as the menu itself tells it. */
	readonly change: (open: boolean, details: { readonly reason: string }) => void;
	/** Asks the Agent again to open its list, which did not open with the menu. */
	readonly retry: () => void;
}

/**
 * A control's menu. Where the Agent lists the values itself, that list opens with the menu, which
 * shows the values as the list last was until then, and closes with it, however the menu goes:
 * dismissed, gone with the view, or closed by the Agent, whose list the person may close where the
 * Agent draws it too. A press on one of the menu's items does not close the list, since what it does
 * with it is the item's own.
 */
export function useControlMenu(shown: ShownControl, list: ControlListActions | null): ControlMenu {
	const { control } = shown;
	const [opened, setOpen] = useState(false);
	const [refusal, setRefusal] = useState<ControlMenuContent['refusal']>(null);
	const listed = control.list !== null && control.list !== 'closed' && control.list.open;
	const [wasListed, setWasListed] = useState(listed);
	const open = opened && (listed || !wasListed);
	if (wasListed !== listed) {
		setWasListed(listed);
		if (!listed) setOpen(false);
	}
	const [last, setLast] = useState<ControlMenuContent>({ refusal, shown });
	if (open && (last.shown !== shown || last.refusal !== refusal)) setLast({ refusal, shown });
	/** Names the menu's opening whose list it holds; null while it holds none. */
	const holding = useRef<symbol | null>(null);
	const letGo = useMemoizedFn((closes: boolean) => {
		if (holding.current === null) return;
		holding.current = null;
		if (closes) list?.close(control);
	});
	useEffect(() => {
		if (!open) holding.current = null;
	}, [open]);
	useEffect(() => () => letGo(true), [letGo]);
	const ask = useMemoizedFn(() => {
		setRefusal(null);
		// What the Agent asks first takes its keys, so its list waits.
		if (list === null || control.list === null || control.state === 'waiting') return;
		const opening = Symbol('opening');
		holding.current = opening;
		const refused = (why: string | null): void => {
			if (holding.current === opening) setRefusal({ reason: why });
		};
		list
			.open(control)
			.then((result) => {
				if (result.kind === 'failed') refused(result.reason);
			})
			.catch(() => refused(null));
	});
	const change = useMemoizedFn((next: boolean, { reason }: { readonly reason: string }) => {
		setOpen(next);
		if (next) ask();
		else letGo(reason !== 'item-press');
	});
	const retry = useMemoizedFn(() => {
		if (open && refusal !== null) ask();
	});
	return { change, content: open ? { refusal, shown } : last, open, retry };
}
