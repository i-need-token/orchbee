import {
	createTypedActionRuntime,
	defineAction,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import {
	CHILD_TERMINAL_DRAWER_ACTION_IDS,
	panelChildTerminalDrawerEdgeInput,
	type ChildTerminalDrawerActionCatalog,
	type PanelChildTerminalDrawerEdgeInput,
} from '../../../../../../../actions/panel-action-contracts';

/** Where the drawer starts below the top of the Panel's terminal area. */
const DRAWER_START = '--ob-comp-workbench-child-terminal-drawer-block-start';
/** How far one key press moves the drawer's top edge, as a share of the Panel's terminal area. */
const KEY_STEP = 0.05;

interface UseWorkbenchChildTerminalDrawerEdgeOptions {
	readonly open: boolean;
	readonly panelId: string;
	readonly parentScope: ActionScope;
	/** Keeps where the top edge settled, as a share of the Panel's terminal area. */
	readonly resize: (start: number) => void;
	readonly runtime: ActionRuntime;
}

interface WorkbenchChildTerminalDrawerEdge {
	readonly edgeReference: React.RefObject<HTMLDivElement | null>;
	readonly endDrag: () => void;
	readonly gapReference: React.RefObject<HTMLDivElement | null>;
	/** The pointer moved this far down from where the drag began, in CSS pixels. */
	readonly moveDrag: (offset: number) => void;
	readonly rootReference: React.RefObject<HTMLDivElement | null>;
	readonly startDrag: () => void;
}

/**
 * The drawer's top edge, which a drag on it moves, and the Panel-divider keys' Up and Down move one
 * step at a time while the drawer is open. Either keeps where the drawer's own styles let the edge
 * settle, as a share of the Panel's terminal area, which every drawer in the window then starts at.
 */
export function useWorkbenchChildTerminalDrawerEdge({
	open,
	panelId,
	parentScope,
	resize,
	runtime,
}: UseWorkbenchChildTerminalDrawerEdgeOptions): WorkbenchChildTerminalDrawerEdge {
	const rootReference = React.useRef<HTMLDivElement>(null);
	const gapReference = React.useRef<HTMLDivElement>(null);
	const edgeReference = React.useRef<HTMLDivElement>(null);
	// Where the edge was as the drag began, and whether it has moved since: a press that stays in
	// place changes nothing.
	const drag = React.useRef<{ moved: boolean; origin: number } | null>(null);
	const startDrag = useMemoizedFn(() => {
		drag.current = { moved: false, origin: edgeReference.current?.offsetTop ?? 0 };
	});
	// The drag moves this drawer alone, which its own styles keep within bounds, until its release.
	const moveDrag = useMemoizedFn((offset: number) => {
		if (drag.current === null) return;
		drag.current.moved = true;
		gapReference.current?.style.setProperty(DRAWER_START, `${drag.current.origin + offset}px`);
	});
	const endDrag = useMemoizedFn(() => {
		const moved = drag.current?.moved === true;
		drag.current = null;
		const edge = edgeReference.current;
		const height = rootReference.current?.clientHeight ?? 0;
		if (moved && edge !== null && height > 0) resize(edge.offsetTop / height);
		gapReference.current?.style.removeProperty(DRAWER_START);
	});
	// One step places the edge for a moment to read where the drawer's styles let it settle, and puts
	// it back before anything paints; the kept share then moves every drawer. At a limit it settles.
	const step = useMemoizedFn((direction: PanelChildTerminalDrawerEdgeInput['direction']) => {
		const edge = edgeReference.current;
		const gap = gapReference.current;
		const height = rootReference.current?.clientHeight ?? 0;
		if (edge === null || gap === null || height <= 0 || drag.current !== null) return false;
		const origin = edge.offsetTop;
		const offset = (direction === 'up' ? -KEY_STEP : KEY_STEP) * height;
		gap.style.setProperty(DRAWER_START, `${origin + offset}px`);
		const settled = edge.offsetTop;
		gap.style.removeProperty(DRAWER_START);
		if (settled === origin) return false;
		resize(settled / height);
		return true;
	});
	const scope = React.useMemo(
		() => runtime.createScope(`workbench.child-terminal-drawer:${panelId}`, parentScope),
		[panelId, parentScope, runtime],
	);
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<ChildTerminalDrawerActionCatalog>(runtime),
		[runtime],
	);

	React.useEffect(() => {
		const registration = typedRuntime.register(
			scope,
			defineAction({
				category: { id: 'panels', title: workbenchMessages.actionCategoryPanels },
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => `child-terminal-drawer:${panelId}`,
					mode: 'foreground',
				},
				getAvailability: (_context, input) =>
					open && input.panelId === panelId ? { kind: 'enabled' } : { kind: 'hidden' },
				handler: {
					execute: (_context, input) =>
						step(input.direction) ? { kind: 'completed' } : { kind: 'unchanged' },
				},
				id: CHILD_TERMINAL_DRAWER_ACTION_IDS.moveEdge,
				input: panelChildTerminalDrawerEdgeInput,
				title: workbenchMessages.panelChildTerminalResize,
			}),
		);
		return () => registration.dispose();
	}, [open, panelId, scope, step, typedRuntime]);

	return { edgeReference, endDrag, gapReference, moveDrag, rootReference, startDrag };
}
