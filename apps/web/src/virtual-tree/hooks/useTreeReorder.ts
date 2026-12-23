import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import * as React from 'react';
import { flushSync } from 'react-dom';

import {
	dragScrollStep,
	followReorderPress,
	type PointerDragCargo,
	type ReorderGesture,
} from '../../pointer-drag';
import { rowsToDrag } from '../interaction/tree-drag';
import type { TreeViewport } from '../layout/TreeViewport';
import type { VirtualTreeRow } from '../model/virtual-tree-types';
import { hitTreeRow, TREE_ROW_CONTROLS, treePointerTarget } from '../utils/tree-row-hit';

/** The runtime custom properties of a row while a drag reorders the rows. */
const REORDER_PROPERTIES = {
	gather: '--ob-comp-virtual-tree-row-reorder-gather',
	offset: '--ob-comp-virtual-tree-row-reorder-offset',
} as const;

/** The view's parts of a drag that reorders its rows. */
interface TreeReorderParts<K, T> {
	/** What the dragged rows carry elsewhere; null for nothing. */
	readonly carry: (
		rows: readonly VirtualTreeRow<K, T>[],
		pressed: VirtualTreeRow<K, T>,
	) => PointerDragCargo | null;
	/** Puts rows before another, or last for null; null for a tree whose rows stay where they are. */
	readonly reorder:
		| ((rows: readonly VirtualTreeRow<K, T>[], before: VirtualTreeRow<K, T> | null) => void)
		| null;
}

/**
 * Lets the pointer reorder the rows of a flat list by dragging one along it, or the selection as one of
 * its rows is dragged, with the squeeze motion of the direct reorder vocabulary; the release asks the
 * view for the move. Where something outside the list takes what the rows carry, the release drops it
 * there instead. Every row shows while a drag lasts, so that a held one stays by the pointer however far
 * the list scrolls. A touch scrolls the list, and a press on a row's control or a Control-press on a Mac
 * never drags.
 */
export function useTreeReorder<K, T>(
	frameReference: React.RefObject<HTMLElement | null>,
	scrollbarReference: React.RefObject<HTMLElement | null>,
	viewport: TreeViewport<K, T>,
	platform: KeyboardShortcutPlatform,
	{ carry, reorder }: TreeReorderParts<K, T>,
): void {
	React.useEffect(() => {
		const frame = frameReference.current;
		if (frame === null || reorder === null) return undefined;
		const { model } = viewport;
		let gesture: ReorderGesture | null = null;
		// The rows in the order the drag started with.
		let rows: readonly VirtualTreeRow<K, T>[] = [];
		// What a move changes shows once React has drawn it.
		let moving = false;
		let moved = false;
		const unsubscribe = model.subscribe(({ kind }) => {
			if (kind !== 'rows') return;
			// A row that only shows something else keeps its place, and the drag goes on.
			const inOrder =
				rows.length === model.rowCount &&
				rows.every(({ key }, index) => model.rowAt(index).key === key);
			if (inOrder) return;
			if (moving) moved = true;
			else gesture?.listChanged();
		});
		const onPointerDown = (event: PointerEvent): void => {
			if (event.button !== 0 || !event.isPrimary) return;
			if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
			// A Control-press on a Mac asks for the row's menu.
			if (event.ctrlKey && platform === 'apple') return;
			const target = treePointerTarget(
				frame,
				scrollbarReference.current,
				event.target,
				TREE_ROW_CONTROLS,
			);
			const hit = target === null ? null : hitTreeRow(frame, viewport, target);
			const list = target?.closest('[data-row-index]')?.parentElement ?? null;
			if (hit === null || hit.sticky || list === null) return;
			if (gesture !== null) {
				if (!gesture.settling()) return;
				gesture.dispose();
			}
			const pressedKey = hit.row.key;
			const elements = (): readonly HTMLElement[] =>
				rows.flatMap(({ key }) => {
					const place = `:scope > [data-row-index="${model.indexOf(key)}"]`;
					return list.querySelector<HTMLElement>(place) ?? [];
				});
			let started: ReorderGesture | null = null;
			started = followReorderPress({
				axis: 'block',
				list,
				movedElements: elements,
				onEnd: () => {
					if (gesture === started) gesture = null;
					rows = [];
					viewport.setShowsEveryRow(false);
				},
				onRelease: (held, before) => {
					moving = true;
					moved = false;
					flushSync(() => {
						reorder(
							held.flatMap((place) => rows[place] ?? []),
							before === null ? null : (rows[before] ?? null),
						);
					});
					moving = false;
					if (moved) started?.listChanged();
				},
				press: event,
				properties: REORDER_PROPERTIES,
				scroll: (clientY) => {
					const step = dragScrollStep(
						clientY - frame.getBoundingClientRect().top,
						viewport.viewportHeight,
					);
					if (step !== 0) flushSync(() => viewport.scrollTo(viewport.scrollTop + step));
				},
				start: () => {
					const pressed = model.indexOf(pressedKey);
					if (pressed < 0) return null;
					const row = model.rowAt(pressed);
					const held = rowsToDrag(model, row);
					flushSync(() => viewport.setShowsEveryRow(true));
					rows = Array.from({ length: model.rowCount }, (_, index) => model.rowAt(index));
					return {
						cargo: carry(held, row),
						elements: elements(),
						held: held.map(({ key }) => model.indexOf(key)),
						pressed,
					};
				},
			});
			gesture = started;
		};
		frame.addEventListener('pointerdown', onPointerDown);
		return () => {
			frame.removeEventListener('pointerdown', onPointerDown);
			unsubscribe();
			gesture?.dispose();
		};
	}, [carry, frameReference, platform, reorder, scrollbarReference, viewport]);
}
