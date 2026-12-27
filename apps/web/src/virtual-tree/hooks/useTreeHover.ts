import { useMemoizedFn } from '@orchbee/foundation/react';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import * as React from 'react';

import { ListHover } from '../../list-hover';
import type { TreeViewport } from '../layout/TreeViewport';
import type { VirtualTreeRow } from '../model/virtual-tree-types';
import type { TreeHoverTarget } from '../types/tree-hover-target';
import { hitTreeRow, TREE_ROW_CONTROLS, treePointerTarget } from '../utils/tree-row-hit';

/** What says what it does itself while the pointer is on it. */
const OWN_HOVERS = `${TREE_ROW_CONTROLS}, [data-slot="tooltip-trigger"]`;

/** An element of a row's content that says its hover's text. */
const TEXT = '[data-tree-hover]';

/** VS Code's `workbench.hover.delay` defaults, in milliseconds. */
const DELAYS: Readonly<Record<KeyboardShortcutPlatform, number>> = { apple: 1500, standard: 500 };

interface TreeHoverHandle<K, T> {
	readonly hover: ListHover<TreeHoverTarget<K, T>>;
	/** Shows the focused row's hover and gives it the keys, as VS Code's `list.showHover`. */
	readonly showFocused: () => void;
}

/**
 * Shows a row's hover while the pointer rests on it, as VS Code's lists do: the text an element of its
 * content says in `data-tree-hover`, below that element at the pointer, or the row's card. One set of
 * listeners and one hover serve the whole tree. A press, a drag, the context menu and a scroll hide it,
 * and so does a change that takes the row from under the pointer.
 */
export function useTreeHover<K, T>(
	frameReference: React.RefObject<HTMLElement | null>,
	scrollbarReference: React.RefObject<HTMLElement | null>,
	viewport: TreeViewport<K, T>,
	platform: KeyboardShortcutPlatform,
	card: ((row: VirtualTreeRow<K, T>) => React.ReactNode) | null,
): TreeHoverHandle<K, T> {
	const contentOf = useMemoizedFn(
		({ element, kind, row }: TreeHoverTarget<K, T>): React.ReactNode =>
			kind === 'text' ? element.getAttribute('data-tree-hover') : (card?.(row) ?? null),
	);
	const delay = DELAYS[platform];
	const hover = React.useMemo(
		() => new ListHover<TreeHoverTarget<K, T>>({ contentOf, delay }),
		[contentOf, delay],
	);
	const hasCards = card !== null;

	React.useEffect(() => {
		const frame = frameReference.current;
		if (frame === null) return undefined;
		const targetOf = (event: PointerEvent): TreeHoverTarget<K, T> | null => {
			const target = treePointerTarget(frame, scrollbarReference.current, event.target, OWN_HOVERS);
			const hit = target === null ? null : hitTreeRow(frame, viewport, target);
			if (target === null || hit === null) return null;
			const { row } = hit;
			const text = target.closest(TEXT);
			if (text !== null && frame.contains(text)) {
				return { element: text, key: row.key, kind: 'text', row };
			}
			const element = hasCards ? target.closest('[data-row-index], [data-sticky-index]') : null;
			return element === null ? null : { element, key: row.key, kind: 'card', row };
		};
		const onPointer = (event: PointerEvent) => {
			// A held button drags, or is about to.
			if (event.pointerType === 'touch' || event.buttons !== 0) return;
			hover.pointerOn(targetOf(event), event.clientX);
		};
		const onPointerLeave = (event: PointerEvent) => {
			hover.pointerOn(null, event.clientX);
		};
		let { scrollTop } = viewport;
		const onViewport = () => {
			if (viewport.scrollTop !== scrollTop) {
				({ scrollTop } = viewport);
				hover.forget();
				return;
			}
			const { target } = hover;
			if (target === null) return;
			const row = viewport.viewportHeight > 0 ? hitTreeRow(frame, viewport, target.element) : null;
			if (row === null || row.row.key !== target.row.key) hover.forget();
		};
		frame.addEventListener('pointerover', onPointer);
		frame.addEventListener('pointermove', onPointer);
		frame.addEventListener('pointerleave', onPointerLeave);
		frame.addEventListener('pointerdown', hover.dismiss, true);
		frame.addEventListener('contextmenu', hover.dismiss, true);
		const unsubscribe = viewport.subscribe(onViewport);
		return () => {
			frame.removeEventListener('pointerover', onPointer);
			frame.removeEventListener('pointermove', onPointer);
			frame.removeEventListener('pointerleave', onPointerLeave);
			frame.removeEventListener('pointerdown', hover.dismiss, true);
			frame.removeEventListener('contextmenu', hover.dismiss, true);
			unsubscribe();
			hover.forget();
		};
	}, [frameReference, hasCards, hover, scrollbarReference, viewport]);

	const showFocused = useMemoizedFn(() => {
		const frame = frameReference.current;
		const { focusIndex } = viewport;
		const element = frame?.querySelector(`[data-row-index="${focusIndex}"]`) ?? null;
		if (frame === null || element === null) return;
		// As in VS Code, a focused row scrolled out of sight shows nothing.
		const bounds = frame.getBoundingClientRect();
		const { bottom, top } = element.getBoundingClientRect();
		if (bottom <= bounds.top || top >= bounds.bottom) return;
		const row = viewport.model.rowAt(focusIndex);
		const text = element.querySelector(TEXT);
		if (text !== null) hover.showFor({ element: text, key: row.key, kind: 'text', row });
		else if (hasCards) hover.showFor({ element, key: row.key, kind: 'card', row });
	});
	return { hover, showFocused };
}
