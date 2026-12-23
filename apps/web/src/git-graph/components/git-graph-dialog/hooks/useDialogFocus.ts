import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, type RefObject } from 'react';

import type { GraphDialog, GraphDialogBlock } from '../../../operations/types/graph-dialog';

/** Whether a part of a dialog is what it asks first. */
function asksFirst(block: GraphDialogBlock): boolean {
	if (block.kind === 'text') return block.asks === true;
	return block.kind === 'checklist' || block.kind === 'plan' || block.kind === 'positions';
}

interface DialogFocus {
	readonly cancelButton: RefObject<HTMLButtonElement | null>;
	/** The dialog's `finalFocus`: the keys go back, unless something else took them meanwhile. */
	readonly finalFocus: () => boolean;
	/** Gives the keys to the control that a part of the dialog waits for, by the part's ID. */
	readonly focusField: (block: string) => void;
	readonly initialFocus: () => HTMLElement | null;
	readonly primaryButton: RefObject<HTMLButtonElement | null>;
}

/**
 * Where a dialog has the keys: in what it asks first, else on its primary answer, or on Cancel where
 * that answer loses something. What it asks may show only once it was read; the keys go there then,
 * unless the person has moved them.
 */
export function useDialogFocus(
	content: RefObject<HTMLElement | null>,
	{ blocks, primary }: GraphDialog,
): DialogFocus {
	const cancelButton = useRef<HTMLButtonElement>(null);
	const primaryButton = useRef<HTMLButtonElement>(null);
	const given = useRef<HTMLElement | null>(null);
	const first = blocks.find(asksFirst)?.id;

	const field = (block: string): HTMLElement | null =>
		content.current?.querySelector<HTMLElement>(`[data-dialog-field="${block}"]`) ?? null;
	const place = (): HTMLElement | null => {
		const asked = first === undefined || primary.destructive ? null : field(first);
		// A name to start from is there to be replaced.
		if (asked instanceof HTMLInputElement && asked.type === 'text') asked.select();
		const answer = primary.destructive || primary.disabled ? cancelButton : primaryButton;
		return asked ?? answer.current;
	};
	const focusFirst = useMemoizedFn(() => {
		const before = given.current;
		if (before === null || before.ownerDocument.activeElement !== before) return;
		given.current = place();
		given.current?.focus();
	});
	useLayoutEffect(() => {
		if (first !== undefined) focusFirst();
	}, [first, focusFirst]);

	return {
		cancelButton,
		finalFocus: useMemoizedFn(() => {
			const { activeElement, body } = document;
			return (
				activeElement === null ||
				activeElement === body ||
				content.current?.contains(activeElement) !== false
			);
		}),
		focusField: useMemoizedFn((block: string) => field(block)?.focus()),
		initialFocus: useMemoizedFn(() => {
			given.current = place();
			return given.current;
		}),
		primaryButton,
	};
}
