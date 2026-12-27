import type { ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import * as React from 'react';

import type { PointerDrag, PointerDragPoint } from '../pointer-drag';
import { useWorkbenchKeyboardScope } from '../workbench-keyboard-scopes';

import { VirtualTreeContent } from './components/virtual-tree-content/VirtualTreeContent';
import { VirtualTreeControls } from './components/virtual-tree-controls/VirtualTreeControls';
import { VirtualTreeFind } from './components/virtual-tree-find/VirtualTreeFind';
import { VirtualTreeFrame } from './components/virtual-tree-frame/VirtualTreeFrame';
import { VirtualTreeHover } from './components/virtual-tree-hover/VirtualTreeHover';
import { VirtualTreeSlot } from './components/virtual-tree-slot/VirtualTreeSlot';
import { VirtualTreeStickyRows } from './components/virtual-tree-sticky-rows/VirtualTreeStickyRows';
import { useHoveredRow } from './hooks/useHoveredRow';
import { useSlotCount } from './hooks/useSlotCount';
import { useTreeDrag } from './hooks/useTreeDrag';
import { useTreeFind } from './hooks/useTreeFind';
import { useTreeHover } from './hooks/useTreeHover';
import { useTreeKeyboard } from './hooks/useTreeKeyboard';
import { useTreePointer } from './hooks/useTreePointer';
import { useTreeReorder } from './hooks/useTreeReorder';
import { useViewportSize } from './hooks/useViewportSize';
import { useVirtualTreeScrollbar } from './hooks/useVirtualTreeScrollbar';
import { useWheelScrolling } from './hooks/useWheelScrolling';
import { virtualTreeKeyChords } from './interaction/tree-keys';
import type { VirtualTreeKeyboardNavigationLabel } from './interaction/type-navigation';
import {
	TreeViewport,
	type VirtualTreeControlKey,
	type VirtualTreeRowHeight,
} from './layout/TreeViewport';
import type { VirtualTreeModel } from './model/VirtualTreeModel';
import type { VirtualTreeRow, VirtualTreeSegment } from './model/virtual-tree-types';
import type { VirtualTreeDragAndDrop, VirtualTreeDropSide } from './types/virtual-tree-drag';
import type {
	VirtualTreeContextMenuEvent,
	VirtualTreeOpenEvent,
} from './types/virtual-tree-events';
import type { VirtualTreeFindOptions } from './types/virtual-tree-find';
import type {
	VirtualTreeRowLeadRenderer,
	VirtualTreeRowRenderer,
} from './types/virtual-tree-row-renderer';
import type { VirtualTreeSurface } from './types/virtual-tree-surface';
import styles from './VirtualTree.module.css';

export interface VirtualTreeProps<K, T> {
	readonly model: VirtualTreeModel<K, T>;
	/** The tree's accessible name. */
	readonly label: string;
	/**
	 * Every row's height in CSS pixels, a list row's 24 by default, or a function that reads a row's.
	 * A function is read for every row whenever it changes identity, so keep it stable.
	 */
	readonly rowHeight?: VirtualTreeRowHeight<K, T>;
	/**
	 * Empty room below the last row in CSS pixels, which the tree scrolls into, as VS Code's lists'
	 * `paddingBottom` leaves it; none unless set. VS Code's Explorer leaves one row's height.
	 */
	readonly paddingBottom?: number;
	/**
	 * How many expanded rows at most stick at the top while their descendants scroll beneath them,
	 * VS Code's 7 by default; 0 turns sticky scroll off. They never cover more than 40% of the tree.
	 */
	readonly maxStickyRows?: number;
	/**
	 * The surface the tree stands on, which its sticky rows and a row held by a reordering drag paint;
	 * the window's ground by default.
	 */
	readonly surface?: VirtualTreeSurface;
	/**
	 * Whether several rows may be selected at once, as in VS Code's trees by default; its source
	 * control graph and outline select one row at most.
	 */
	readonly multipleSelection?: boolean | undefined;
	readonly renderRow: VirtualTreeRowRenderer<K, T>;
	/**
	 * The card a row shows beside the tree while the pointer rests on it, as VS Code's source control
	 * graph and timeline show theirs; null for a row without one. An element of a row's content that
	 * says a text in `data-tree-hover`, such as a file's path, shows that text instead, as VS Code's
	 * labels do, in every tree. Mod+K Mod+I shows the focused row's.
	 */
	readonly hoverCard?: ((row: VirtualTreeRow<K, T>) => React.ReactNode) | undefined;
	/**
	 * Draws what a row starts with in place of its indentation, as VS Code's source control graph
	 * draws its lanes; without it, or for a row it answers null for, the row indents by its depth.
	 */
	readonly renderLead?: VirtualTreeRowLeadRenderer<K, T> | undefined;
	/**
	 * Names the element of a row that holds its own controls, as VS Code's SCM input and action button
	 * rows do, and answers null for any other row. The row keeps that element while it is in sight, so
	 * its controls keep their focus and state as rows come and go above it, draws no twistie and
	 * paints no hover or selection. Rows need different names; keep the function stable.
	 */
	readonly controlKey?: VirtualTreeControlKey<K, T> | undefined;
	/**
	 * Whether a row that cannot expand gives its twistie's room to the icon its content starts with,
	 * which then lines up with the twisties of the rows beside it, as VS Code's trees align file icons
	 * with folder twisties when the file icon theme draws no folder icons. A row it answers false for,
	 * and every row without it, keeps the room.
	 */
	readonly alignIconWithTwistie?: ((row: VirtualTreeRow<K, T>) => boolean) | undefined;
	/** Which platform's keys the tree answers to, as VS Code's lists do on it. */
	readonly platform: KeyboardShortcutPlatform;
	/**
	 * The tree's widget in the shortcut catalog, such as `{ widget: 'explorer' }`. While the tree has
	 * focus, the bindings declared with the scope `widget:explorer` apply first, resolved in
	 * `actionScope` when given, and then the tree's own keys, which no wider binding takes. A list of
	 * tabs names those it selects for the Actions of wider bindings through `listedTabs`, one function
	 * across renders. Without it the tree registers no keyboard scope, and a wider binding takes a key it
	 * shares with the tree.
	 */
	readonly keyboardScope?:
		| {
				readonly widget: string;
				readonly actionScope?: ActionScope | undefined;
				readonly listedTabs?: (() => unknown) | undefined;
		  }
		| undefined;
	/**
	 * The view's own Escape, between closing the find and clearing the selection, which reports
	 * whether it applied, as VS Code's Explorer cancels a cut there.
	 */
	readonly onEscape?: (() => boolean) | undefined;
	/** Opens a row: on a click, a double click, a middle click, or a key that selects one row. */
	readonly onOpen?: ((event: VirtualTreeOpenEvent<K, T>) => void) | undefined;
	/**
	 * Hears a request for the context menu once the tree has focused its row. The menu itself comes
	 * from a view's `ContextMenu` trigger around the tree, which the same event opens.
	 */
	readonly onContextMenu?: ((event: VirtualTreeContextMenuEvent<K, T>) => void) | undefined;
	/** A double click on the empty space below the rows, where VS Code's Explorer begins a new file. */
	readonly onDoubleClickEmpty?: (() => void) | undefined;
	/**
	 * A row's text for type navigation and the find, such as a file's name; without it, typing does
	 * nothing and the tree has no find. VS Code's Explorer gives a compact row its items' names joined
	 * by `/`, and its SCM view gives a commit input none, null, which stays while the find filters.
	 */
	readonly keyboardNavigationLabel?: VirtualTreeKeyboardNavigationLabel<K, T> | undefined;
	/**
	 * How the find starts, which the tree has while it has `keyboardNavigationLabel`: Mod+Alt+F or F3
	 * opens it above the rows, as VS Code's `list.find` does. A new default mode or match type applies
	 * at once, as a change to VS Code's settings does, and a provider finds rows the model has not
	 * loaded.
	 */
	readonly find?: VirtualTreeFindOptions<K, T> | undefined;
	/**
	 * Lets the pointer drag rows and drop on them, as VS Code's tree does through its drag and drop
	 * controller; without a part, the tree neither drags nor takes drops.
	 */
	readonly dragAndDrop?: VirtualTreeDragAndDrop<K, T> | undefined;
	/**
	 * Whether the selection goes along as keys move focus, and the row they reach opens, as VS Code's
	 * Search results do through their lists' `selectionNavigation`; the keys leave it otherwise.
	 */
	readonly selectionNavigation?: boolean | undefined;
	/**
	 * Keeps a click on a row that expands, and Enter, to selecting it: its twistie, a double click,
	 * Space and the arrow keys toggle it, as a tree with VS Code's `expandOnlyOnTwistieClick` does.
	 */
	readonly expandsOnTwistieOnly?: boolean | undefined;
	/**
	 * Whether the rows recede while one holds an input, whose own content stays as it is, as VS Code's
	 * Explorer draws its rows while a name is typed.
	 */
	readonly dimmed?: boolean | undefined;
	/** Holds the tree's focusable element, for a view that moves focus to the tree. */
	readonly treeReference?: React.RefObject<HTMLDivElement | null> | undefined;
}

/**
 * A tree or list over a `VirtualTreeModel`, drawing only the rows in sight. It fills its container,
 * which must give it a definite size, scrolls by the wheel and its scrollbar as VS Code's lists do,
 * keeps the model's scroll offset, so a tree shown again opens where it was left, and keeps the rows
 * whose descendants are in sight stuck at the top, as VS Code's sticky scroll does. Keys, clicks,
 * the context menu and dragging work as in VS Code's trees, and on the items of a compact row as on
 * VS Code's compact folders, whose names `renderRow` draws with `VirtualTreeSegments`.
 */
export function VirtualTree<K, T>({
	alignIconWithTwistie,
	controlKey,
	dimmed = false,
	dragAndDrop,
	expandsOnTwistieOnly = false,
	find: findOptions,
	hoverCard,
	keyboardNavigationLabel,
	keyboardScope,
	label,
	maxStickyRows,
	model,
	multipleSelection = true,
	onContextMenu,
	onDoubleClickEmpty,
	onEscape,
	onOpen,
	paddingBottom,
	platform,
	renderLead,
	renderRow,
	rowHeight,
	selectionNavigation = false,
	surface = 'ground',
	treeReference,
}: VirtualTreeProps<K, T>): React.ReactNode {
	const treeId = React.useId();
	const ownFrameReference = React.useRef<HTMLDivElement>(null);
	const frameReference = treeReference ?? ownFrameReference;
	const scrollbarReference = React.useRef<HTMLDivElement>(null);
	const viewport = React.useMemo(() => new TreeViewport(model), [model]);
	React.useLayoutEffect(() => {
		viewport.setRowHeight(rowHeight);
	}, [rowHeight, viewport]);
	React.useLayoutEffect(() => {
		viewport.setPaddingBottom(paddingBottom);
	}, [paddingBottom, viewport]);
	React.useLayoutEffect(() => {
		viewport.setMaxStickyRows(maxStickyRows);
	}, [maxStickyRows, viewport]);
	React.useLayoutEffect(() => {
		viewport.setControlKey(controlKey);
	}, [controlKey, viewport]);
	const slotCount = useSlotCount(viewport);
	useViewportSize(frameReference, viewport);
	useWheelScrolling(frameReference, viewport);
	useHoveredRow(frameReference, viewport);
	useVirtualTreeScrollbar(frameReference, scrollbarReference, viewport);
	const open = useMemoizedFn((event: VirtualTreeOpenEvent<K, T>) => onOpen?.(event));
	const showContextMenu = useMemoizedFn((event: VirtualTreeContextMenuEvent<K, T>) =>
		onContextMenu?.(event),
	);
	const doubleClickEmpty = useMemoizedFn(() => onDoubleClickEmpty?.());
	const navigationLabel = useMemoizedFn(
		(row: VirtualTreeRow<K, T>) => keyboardNavigationLabel?.(row) ?? null,
	);
	const rowLabel = keyboardNavigationLabel === undefined ? null : navigationLabel;
	const focusTree = useMemoizedFn(() => {
		frameReference.current?.focus();
	});
	const find = useTreeFind(viewport, rowLabel, findOptions, focusTree);
	const escape = useMemoizedFn(() => onEscape?.() === true);
	useTreeKeyboard(
		frameReference,
		viewport,
		platform,
		open,
		rowLabel,
		find,
		escape,
		multipleSelection,
		selectionNavigation,
		expandsOnTwistieOnly,
	);
	useTreePointer(
		frameReference,
		scrollbarReference,
		viewport,
		platform,
		open,
		showContextMenu,
		multipleSelection,
		expandsOnTwistieOnly,
		doubleClickEmpty,
	);
	const dragItems = useMemoizedFn(
		(items: readonly VirtualTreeSegment<K, T>[], pressed: VirtualTreeSegment<K, T>) =>
			dragAndDrop?.drag?.(items, pressed) ?? null,
	);
	const dragTakes = useMemoizedFn((drag: PointerDrag) => dragAndDrop?.takes?.(drag) !== false);
	const dragOver = useMemoizedFn(
		(drag: PointerDrag, target: VirtualTreeSegment<K, T> | null) =>
			dragAndDrop?.over?.(drag, target) ?? null,
	);
	const dropOn = useMemoizedFn(
		(
			drag: PointerDrag,
			target: VirtualTreeSegment<K, T> | null,
			side: VirtualTreeDropSide,
			point: PointerDragPoint,
		) => {
			dragAndDrop?.drop?.(drag, target, side, point);
		},
	);
	const reorderRows = useMemoizedFn(
		(rows: readonly VirtualTreeRow<K, T>[], before: VirtualTreeRow<K, T> | null) => {
			dragAndDrop?.reorder?.(rows, before);
		},
	);
	const reorders = dragAndDrop?.reorder !== undefined;
	useTreeDrag(frameReference, scrollbarReference, viewport, {
		drag: dragAndDrop?.drag === undefined || reorders ? null : dragItems,
		drop: dropOn,
		over: dragAndDrop?.over === undefined ? null : dragOver,
		takes: dragAndDrop?.takes === undefined ? null : dragTakes,
	});
	useTreeReorder(frameReference, scrollbarReference, viewport, platform, {
		carry: dragItems,
		reorder: reorders ? reorderRows : null,
	});
	const { hover, showFocused } = useTreeHover(
		frameReference,
		scrollbarReference,
		viewport,
		platform,
		hoverCard ?? null,
	);
	useWorkbenchKeyboardScope(
		frameReference,
		keyboardScope === undefined
			? null
			: {
					actionScope: keyboardScope.actionScope,
					kind: 'widget',
					listedTabs: keyboardScope.listedTabs,
					showHover: showFocused,
					widget: keyboardScope.widget,
					yields: virtualTreeKeyChords(platform, find !== null),
				},
	);

	const slots: React.ReactNode[] = [];
	for (let slot = 0; slot < slotCount; slot += 1) {
		slots.push(
			<VirtualTreeSlot
				alignIconWithTwistie={alignIconWithTwistie}
				key={slot}
				renderLead={renderLead}
				renderRow={renderRow}
				slot={slot}
				treeId={treeId}
				viewport={viewport}
			/>,
		);
	}
	return (
		<div className={styles['root']} data-slot='virtual-tree'>
			{find === null ? null : <VirtualTreeFind find={find} platform={platform} />}
			<VirtualTreeFrame
				dimmed={dimmed}
				label={label}
				multipleSelection={multipleSelection}
				ref={frameReference}
				scrollbarReference={scrollbarReference}
				surface={surface}
				treeId={treeId}
				viewport={viewport}
			>
				<VirtualTreeContent viewport={viewport}>
					{slots}
					<VirtualTreeSlot
						alignIconWithTwistie={alignIconWithTwistie}
						key='focused'
						renderLead={renderLead}
						renderRow={renderRow}
						slot='focused'
						treeId={treeId}
						viewport={viewport}
					/>
					<VirtualTreeControls
						renderLead={renderLead}
						renderRow={renderRow}
						treeId={treeId}
						viewport={viewport}
					/>
				</VirtualTreeContent>
				<VirtualTreeStickyRows renderLead={renderLead} renderRow={renderRow} viewport={viewport} />
			</VirtualTreeFrame>
			<VirtualTreeHover hover={hover} />
		</div>
	);
}
