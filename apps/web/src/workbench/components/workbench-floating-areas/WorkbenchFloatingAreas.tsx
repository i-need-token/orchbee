import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	Button,
	ContextMenu,
	ContextMenuTrigger,
	DropdownMenu,
	DropdownMenuTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchFloatingAreaPlace } from '../../../workbench-layout-storage';
import type {
	WorkbenchFloatingAreaCorner,
	WorkbenchFloatingAreaModes,
} from '../../model/WorkbenchFloatingAreaModes';
import type { WorkbenchFloatingAreaPlaces } from '../../model/WorkbenchFloatingAreaPlaces';
import type { WorkbenchFloatDrop } from '../../model/WorkbenchFloatDrop';
import type { WorkbenchActionMenuEntry } from '../../types/workbench-action-menu';
import type { WorkbenchTerminalLastLines } from '../../types/workbench-terminal-last-lines';
import type { WorkbenchAgentStatusView } from '../../utils/formatWorkbenchAgentStatus';
import { WorkbenchActionContextMenuContent } from '../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { WorkbenchActionDropdownMenuContent } from '../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import type { WorkbenchTerminalContext } from '../../model/WorkbenchProjectWorkspaceRuntime';
import { FloatingAreaPip } from './components/floating-area-pip/FloatingAreaPip';
import { useFloatingAreaPresses } from './hooks/useFloatingAreaPresses';
import {
	fittedFloatingAreaPlace,
	movedFloatingAreaPlace,
	openingFloatingAreaPlaces,
	resizedFloatingAreaPlace,
	type FloatingAreaEdges,
	type FloatingAreaMeasure,
} from './utils/floating-area-places';
import styles from './WorkbenchFloatingAreas.module.css';

/**
 * A picture in picture of another surface, as the file overlay's: its box in the window, by corner.
 */
export interface WorkbenchFloatingAreasBeside {
	readonly box: {
		readonly height: number;
		readonly left: number;
		readonly top: number;
		readonly width: number;
	};
	readonly corner: WorkbenchFloatingAreaCorner;
}

interface WorkbenchFloatingAreasProps {
	/** The shown Workspace's floating Areas of Tabs, oldest first. */
	readonly areas: readonly WorkbenchTerminalContext[];
	/**
	 * Another picture in picture, whose corner's cards stand past it, in one column with it, as do
	 * those at the other corner of its side, top or bottom, that would meet it.
	 */
	readonly beside: WorkbenchFloatingAreasBeside | null;
	/**
	 * The place to float a dragged content or Panel, which shows while such a drag runs; the cards
	 * let the drag through to the places beneath meanwhile.
	 */
	readonly floatDrop: WorkbenchFloatDrop;
	/** A window's own rows of its menu, between how it shows and its Close. */
	readonly menuEntries: (terminalContextId: string) => readonly WorkbenchActionMenuEntry[];
	/** How each window shows in this window. */
	readonly modes: WorkbenchFloatingAreaModes;
	/** The Agent state of each terminal, by its Presentation, which a picture in picture shows. */
	readonly agentStatuses: ReadonlyMap<string, WorkbenchAgentStatusView>;
	/** The last line of each terminal a picture in picture shows, where the window reads them. */
	readonly lastLines: WorkbenchTerminalLastLines | undefined;
	/** Closes a window with all its Tabs. */
	readonly onClose: (terminalContextId: string) => void;
	/** Restores a window from picture in picture, in front and with the keys. */
	readonly onRestore: (terminalContextId: string) => void;
	/** Shrinks a window to picture in picture. */
	readonly onShrink: (terminalContextId: string) => void;
	/** The Panels of an Area's active Tab. */
	readonly renderBody: (context: WorkbenchTerminalContext) => React.ReactNode;
	/** An Area's own Tab row, which is its title bar. */
	readonly renderTabRow: (context: WorkbenchTerminalContext) => React.ReactNode;
	/** Where this device keeps each window. */
	readonly places: WorkbenchFloatingAreaPlaces;
}

/** The height of a window's title bar, which a window opening where another stands steps by. */
const TITLE_BAR_HEIGHT = '--ob-comp-workbench-horizontal-chrome-height';

/** A pointer that moves or resizes a window, with where the window stood when it pressed. */
interface FloatingAreaDrag {
	readonly area: { readonly height: number; readonly width: number };
	/** The edges a resize moves; null for a move. */
	readonly edges: FloatingAreaEdges | null;
	readonly id: string;
	readonly place: WorkbenchFloatingAreaPlace;
	readonly to: WorkbenchFloatingAreaPlace;
	readonly x: number;
	readonly y: number;
}

/** How the cards at a corner stand beside another picture in picture. */
interface BesideReach {
	/** From the corner's side of the terminal area to the column's side, 0 for its own. */
	readonly side: number;
	/** From the corner's top or bottom of the terminal area to the far edge of the other one. */
	readonly start: number;
}

const NO_REACHES: ReadonlyMap<WorkbenchFloatingAreaCorner, BesideReach> = new Map();

const CORNERS: readonly WorkbenchFloatingAreaCorner[] = [
	'bottom-left',
	'bottom-right',
	'top-left',
	'top-right',
];

/**
 * How the cards in `layer`, the terminal area's floating windows, stand beside `beside`, by corner:
 * at its own corner they start past it and keep to its side, in one column with it; at the other
 * corner of its side, top or bottom, they start past it where their column would stand across it,
 * so that no picture in picture covers another. The other one keeps its own free place.
 */
function besideReaches(
	layer: HTMLElement | null,
	beside: WorkbenchFloatingAreasBeside | null,
): ReadonlyMap<WorkbenchFloatingAreaCorner, BesideReach> {
	if (layer === null || beside === null) return NO_REACHES;
	const frame = layer.getBoundingClientRect();
	const { box, corner } = beside;
	const top = corner.startsWith('top');
	const start = top ? box.top + box.height - frame.top : frame.bottom - box.top;
	const side = corner.endsWith('left') ? box.left - frame.left : frame.right - box.left - box.width;
	const reaches = new Map([[corner, { side, start }]]);
	for (const column of layer.children) {
		const other = CORNERS.find((each) => each === column.getAttribute('data-corner'));
		if (other === undefined || other === corner || other.startsWith('top') !== top) continue;
		// A column at another corner keeps its own side, wherever it starts.
		const { left, right } = column.getBoundingClientRect();
		if (left < box.left + box.width && box.left < right) reaches.set(other, { side: 0, start });
	}
	return reaches;
}

function sameReaches(
	left: ReadonlyMap<WorkbenchFloatingAreaCorner, BesideReach>,
	right: ReadonlyMap<WorkbenchFloatingAreaCorner, BesideReach>,
): boolean {
	if (left.size !== right.size) return false;
	for (const [corner, reach] of left) {
		const other = right.get(corner);
		if (other?.side !== reach.side || other.start !== reach.start) return false;
	}
	return true;
}

/** The handles on a window's four sides and four corners, each with the edges it moves. */
const RESIZE_HANDLES: readonly (readonly [string, FloatingAreaEdges])[] = [
	['n', { top: true }],
	['s', { bottom: true }],
	['e', { right: true }],
	['w', { left: true }],
	['ne', { right: true, top: true }],
	['nw', { left: true, top: true }],
	['se', { bottom: true, right: true }],
	['sw', { bottom: true, left: true }],
];

/** Presses on these belong to the Tab row or the window's buttons, never to a move of the window. */
const NOT_A_HANDLE = '[role="tab"], button, input, [data-tab-id], [data-group-id]';

/**
 * Whether a press lands on the title bar itself, its Tab row's blank after the last Tab included,
 * which moves the window, rather than on a control. A press in a menu the bar opened reaches the
 * bar only through React's tree, from outside its element, and stays the menu's.
 */
function onTitleBar({ currentTarget, target }: React.SyntheticEvent): boolean {
	return (
		target instanceof Element &&
		currentTarget.contains(target) &&
		target.closest(NOT_A_HANDLE) === null
	);
}

/**
 * The shown Workspace's floating Areas of Tabs, as windows over the terminal area. Each window's
 * title bar is its own Tab row with the window's menu, picture in picture, expand and close; a
 * press raises it, a drag of its title bar's empty space moves it, a right-click there opens the
 * window's menu, its sides and corners resize it and a double click there expands or restores it.
 * Places and stacking are this device's; how each window shows lasts while this window runs, so a
 * window another window created, or that a later run finds, starts as picture in picture: a card in
 * the corner that names what the window shows and restores it, with the keys, on a click.
 */
export function WorkbenchFloatingAreas({
	areas,
	beside,
	floatDrop,
	menuEntries,
	agentStatuses,
	lastLines,
	modes,
	onClose,
	onRestore,
	onShrink,
	places: placeStore,
	renderBody,
	renderTabRow,
}: WorkbenchFloatingAreasProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const shownModes = React.useSyncExternalStore(
		modes.subscribe,
		modes.getSnapshot,
		modes.getSnapshot,
	);
	// A window keeps the mode it first appeared with.
	React.useLayoutEffect(() => {
		modes.adopt(areas.map((area) => area.terminalContextId));
	});
	const corners = React.useSyncExternalStore(modes.subscribe, modes.getCorners, modes.getCorners);
	const places = React.useSyncExternalStore(
		placeStore.subscribe,
		placeStore.getSnapshot,
		placeStore.getSnapshot,
	);
	const [drag, setDrag] = React.useState<FloatingAreaDrag | null>(null);
	const [container, setContainer] = React.useState<HTMLDivElement | null>(null);
	// The terminal area's size, read before the first paint and again as it changes.
	const [measure, setMeasure] = React.useState<FloatingAreaMeasure | null>(null);
	React.useLayoutEffect(() => {
		const ownerWindow = container?.ownerDocument.defaultView;
		if (container === null || !ownerWindow) return undefined;
		const titleBar = Number.parseFloat(
			ownerWindow.getComputedStyle(container).getPropertyValue(TITLE_BAR_HEIGHT),
		);
		const read = (): void => {
			const next: FloatingAreaMeasure = {
				height: container.clientHeight,
				titleBar: Number.isFinite(titleBar) ? titleBar : 0,
				width: container.clientWidth,
			};
			setMeasure((current) =>
				current?.width === next.width &&
				current.height === next.height &&
				current.titleBar === next.titleBar
					? current
					: next,
			);
		};
		read();
		const observer = new ownerWindow.ResizeObserver(read);
		observer.observe(container);
		return () => {
			observer.disconnect();
		};
	}, [container]);
	// While a drag of a content or a Panel runs, the cards let it through to the places beneath.
	const dragRuns = React.useSyncExternalStore(
		floatDrop.subscribe,
		() => floatDrop.getSnapshot().shown,
		() => floatDrop.getSnapshot().shown,
	);
	useFloatingAreaPresses(container);
	const { keep } = placeStore;
	const kept = new Map(places.map((place) => [place.id, place]));
	// Windows shown as windows; one with no kept place yet opens clear of the ones standing there.
	const standing = areas
		.map(({ terminalContextId }) => terminalContextId)
		.filter((id) => (shownModes.get(id) ?? modes.modeOf(id)) !== 'pip');
	// A terminal area laid out to nothing, as a hidden one is, has no place to open a window at yet.
	const opening =
		measure === null || measure.width <= 0 || measure.height <= 0
			? []
			: openingFloatingAreaPlaces(
					standing.filter((id) => !kept.has(id)),
					standing.flatMap((id) => kept.get(id) ?? []),
					measure,
				);
	// A window keeps the place it opened at as others come and go.
	React.useLayoutEffect(() => {
		for (const place of opening) placeStore.seed(place);
	});
	/** Where a window shows, in the terminal area as it is now; null until it has a place. */
	const placeOf = (id: string): WorkbenchFloatingAreaPlace | null => {
		const place = kept.get(id) ?? opening.find((each) => each.id === id);
		if (place === undefined) return null;
		return measure === null ? place : fittedFloatingAreaPlace(place, measure);
	};
	/** Puts a window above the others, as a press on it does. */
	const raise = useMemoizedFn((id: string) => {
		placeStore.raise(id);
	});
	const startDrag = useMemoizedFn(
		(event: React.PointerEvent, id: string, edges: FloatingAreaEdges | null) => {
			const place = placeOf(id);
			if (event.button !== 0 || container === null || place === null) return;
			event.preventDefault();
			event.currentTarget.setPointerCapture(event.pointerId);
			setDrag({
				area: { height: container.clientHeight, width: container.clientWidth },
				edges,
				id,
				place,
				to: place,
				x: event.clientX,
				y: event.clientY,
			});
		},
	);
	const moveDrag = useMemoizedFn((event: React.PointerEvent) => {
		if (drag === null) return;
		const deltaX = event.clientX - drag.x;
		const deltaY = event.clientY - drag.y;
		const to =
			drag.edges === null
				? movedFloatingAreaPlace(drag.place, deltaX, deltaY, drag.area)
				: resizedFloatingAreaPlace(drag.place, drag.edges, deltaX, deltaY, drag.area);
		setDrag({ ...drag, to });
	});
	const endDrag = useMemoizedFn(() => {
		if (drag === null) return;
		setDrag(null);
		keep([...places.filter((each) => each.id !== drag.id), drag.to]);
	});
	// Escape puts a window that is moving or resizing back where it stood.
	React.useEffect(() => {
		if (drag === null) return undefined;
		const cancel = (event: KeyboardEvent): void => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			event.stopPropagation();
			setDrag(null);
		};
		window.addEventListener('keydown', cancel, true);
		return () => window.removeEventListener('keydown', cancel, true);
	}, [drag]);
	// Windows stack in the order they were last raised; one just opening stands above them.
	const stacking = (id: string, index: number): number => {
		const at = places.findIndex((place) => place.id === id);
		return at < 0 ? places.length + 1 + index : at + 1;
	};
	// A window's menu: how it shows, its own rows, then its Close.
	const windowMenu = (id: string, expanded: boolean): readonly WorkbenchActionMenuEntry[] => {
		const own = menuEntries(id);
		return [
			{
				icon: 'picture-in-picture',
				id: 'pip',
				kind: 'command',
				label: intl.formatMessage(workbenchMessages.floatingWindowPip),
				onSelect: () => onShrink(id),
			},
			{
				icon: expanded ? 'screen-normal' : 'screen-full',
				id: 'expand',
				kind: 'command',
				label: intl.formatMessage(
					expanded
						? workbenchMessages.floatingWindowRestore
						: workbenchMessages.floatingWindowExpand,
				),
				onSelect: () => modes.set(id, expanded ? 'window' : 'expanded'),
			},
			...(own.length === 0
				? []
				: [{ id: 'floating-window-rows', kind: 'separator' } as const, ...own]),
			{ id: 'floating-window-close', kind: 'separator' },
			{
				destructive: true,
				icon: 'close',
				id: 'close',
				kind: 'command',
				label: intl.formatMessage(workbenchMessages.floatingWindowClose),
				onSelect: () => onClose(id),
			},
		];
	};
	const windows: React.ReactNode[] = [];
	const cards = new Map<WorkbenchFloatingAreaCorner, React.ReactNode[]>();
	for (const [index, context] of areas.entries()) {
		const id = context.terminalContextId;
		const mode = shownModes.get(id) ?? modes.modeOf(id);
		if (mode === 'pip') {
			const corner = corners.get(id) ?? 'bottom-right';
			cards.set(corner, [
				...(cards.get(corner) ?? []),
				<FloatingAreaPip
					agentStatuses={agentStatuses}
					context={context}
					key={id}
					lastLines={lastLines}
					onClose={() => onClose(id)}
					onMove={(to) => modes.moveCorner(id, to)}
					onRestore={() => onRestore(id)}
				/>,
			]);
			continue;
		}
		const place = drag?.id === id ? drag.to : placeOf(id);
		// A window opening shows once the terminal area is measured, before the first paint.
		if (place === null) continue;
		const expanded = mode === 'expanded';
		windows.push(
			<section
				aria-label={intl.formatMessage(workbenchMessages.floatingWindowLabel)}
				className={styles['window']}
				data-dragging={drag?.id === id || undefined}
				data-mode={mode}
				data-slot='workbench-floating-window'
				data-terminal-context-id={id}
				key={id}
				onPointerDownCapture={() => raise(id)}
				// Expanded, the window covers the terminal area whatever its place.
				style={{
					'--ob-comp-workbench-floating-window-block-size': `${place.height * 100}%`,
					'--ob-comp-workbench-floating-window-block-start': `${place.top * 100}%`,
					'--ob-comp-workbench-floating-window-inline-size': `${place.width * 100}%`,
					'--ob-comp-workbench-floating-window-inline-start': `${place.left * 100}%`,
					'--ob-comp-workbench-floating-window-layer': String(stacking(id, index)),
				}}
			>
				<ContextMenu>
					<ContextMenuTrigger
						className={styles['titleBar']}
						// Only the title bar's own space opens the window's menu; a Tab and a button keep theirs.
						onContextMenu={(event) => {
							if (!onTitleBar(event)) event.preventBaseUIHandler();
						}}
						onDoubleClick={(event) => {
							if (onTitleBar(event)) modes.set(id, expanded ? 'window' : 'expanded');
						}}
						onLostPointerCapture={endDrag}
						onPointerDown={(event) => {
							if (!expanded && onTitleBar(event)) startDrag(event, id, null);
						}}
						onPointerMove={moveDrag}
						onPointerUp={endDrag}
						render={<header />}
					>
						<div className={styles['tabRow']}>{renderTabRow(context)}</div>
						<div className={styles['buttons']}>
							<DropdownMenu>
								<DropdownMenuTrigger
									render={
										<Button
											aria-label={intl.formatMessage(workbenchMessages.floatingWindowMenu)}
											size='icon-sm'
											variant='ghost'
										/>
									}
								>
									<ProductIcon name='ellipsis' />
								</DropdownMenuTrigger>
								<WorkbenchActionDropdownMenuContent
									align='end'
									entries={windowMenu(id, expanded)}
								/>
							</DropdownMenu>
							<Button
								aria-label={intl.formatMessage(workbenchMessages.floatingWindowPip)}
								onClick={() => onShrink(id)}
								size='icon-sm'
								variant='ghost'
							>
								<ProductIcon name='picture-in-picture' />
							</Button>
							<Button
								aria-label={intl.formatMessage(
									expanded
										? workbenchMessages.floatingWindowRestore
										: workbenchMessages.floatingWindowExpand,
								)}
								onClick={() => modes.set(id, expanded ? 'window' : 'expanded')}
								size='icon-sm'
								variant='ghost'
							>
								<ProductIcon name={expanded ? 'screen-normal' : 'screen-full'} />
							</Button>
							<Button
								aria-label={intl.formatMessage(workbenchMessages.floatingWindowClose)}
								onClick={() => onClose(id)}
								size='icon-sm'
								variant='ghost'
							>
								<ProductIcon name='close' />
							</Button>
						</div>
					</ContextMenuTrigger>
					<WorkbenchActionContextMenuContent entries={windowMenu(id, expanded)} />
				</ContextMenu>
				<div className={styles['body']}>{renderBody(context)}</div>
				{expanded
					? null
					: RESIZE_HANDLES.map(([side, edges]) => (
							<div
								aria-hidden
								className={styles['resize']}
								data-side={side}
								key={side}
								onLostPointerCapture={endDrag}
								onPointerDown={(event) => startDrag(event, id, edges)}
								onPointerMove={moveDrag}
								onPointerUp={endDrag}
							/>
						))}
			</section>,
		);
	}
	// Where the cards at each corner stand beside the other picture in picture, read once their
	// columns stand, and again as the corners they take or the terminal area change.
	const cardCorners = [...cards.keys()].sort().join(' ');
	const [reaches, setReaches] = React.useState(NO_REACHES);
	React.useLayoutEffect(() => {
		const next = besideReaches(container, beside);
		setReaches((current) => (sameReaches(current, next) ? current : next));
	}, [beside, cardCorners, container, measure]);
	return (
		<div
			className={styles['root']}
			data-drag-through={dragRuns || undefined}
			data-slot='workbench-floating-areas'
			ref={setContainer}
		>
			{windows}
			{[...cards].map(([corner, column]) => {
				const reach = reaches.get(corner) ?? null;
				return (
					<div
						className={styles['pipColumn']}
						data-beside={reach === null ? undefined : ''}
						data-corner={corner}
						key={corner}
						style={{
							'--ob-comp-workbench-floating-pip-column-side': `${reach?.side ?? 0}px`,
							'--ob-comp-workbench-floating-pip-column-start': `${reach?.start ?? 0}px`,
						}}
					>
						{column}
					</div>
				);
			})}
		</div>
	);
}
