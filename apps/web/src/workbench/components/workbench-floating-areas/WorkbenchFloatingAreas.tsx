import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileBarMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	Button,
	ContextMenu,
	ContextMenuTrigger,
	DropdownMenu,
	DropdownMenuTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import * as React from 'react';
import { createPortal, flushSync } from 'react-dom';

import { runningPointerDrags } from '../../../pointer-drag';
import type { WorkbenchFloatingAreaPlace } from '../../../workbench-layout-storage';
import type {
	WorkbenchFloatingAreaCorner,
	WorkbenchFloatingAreaModes,
} from '../../model/WorkbenchFloatingAreaModes';
import type { WorkbenchFloatingAreaPlaces } from '../../model/WorkbenchFloatingAreaPlaces';
import type { WorkbenchActionMenuEntry } from '../../types/workbench-action-menu';
import type { WorkbenchTerminalLastLines } from '../../types/workbench-terminal-last-lines';
import type { WorkbenchAgentStatusView } from '../../utils/formatWorkbenchAgentStatus';
import { WorkbenchActionContextMenuContent } from '../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { WorkbenchActionDropdownMenuContent } from '../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import type { WorkbenchTerminalContext } from '../../model/WorkbenchProjectWorkspaceRuntime';
import { FloatingAreaPip } from './components/floating-area-pip/FloatingAreaPip';
import { FloatingPipCard } from './components/floating-pip-card/FloatingPipCard';
import { useFloatingAreasOverDividers } from './hooks/useFloatingAreasOverDividers';
import {
	fittedFloatingAreaPlace,
	movedFloatingAreaPlace,
	openingFloatingAreaPlaces,
	resizedFloatingAreaPlace,
	type FloatingAreaEdges,
	type FloatingAreaMeasure,
} from './utils/floating-area-places';
import {
	placeFloatingPips,
	sameFloatingPipPlaces,
	type FloatingPipPlace,
} from './utils/floating-pip-places';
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

/** The shown Workspace's File Bar while it floats and shows in this window, as one more window. */
export interface WorkbenchFloatingFileBar {
	/** Its views, which fill its window below the title bar. */
	readonly body: React.ReactNode;
	/** What its picture in picture says beneath its name: the view it shows. */
	readonly detail: string;
	/** Hides it in this window, which its window's close does, since a File Bar never closes. */
	readonly hide: () => void;
	/** Its Area, which names its window among the floating ones. */
	readonly id: string;
	/** Its window's own rows of its menu, between how it shows and its Hide: Put back in layout. */
	readonly menuEntries: readonly WorkbenchActionMenuEntry[];
	/** Shows its active view with the keys, which brings its window out of picture in picture. */
	readonly restore: () => void;
	/** Shrinks its window to picture in picture, giving the keys it held back to the terminal. */
	readonly shrink: () => void;
}

/** A floating window: an Area of Tabs, or the File Bar. */
type FloatingWindow =
	| { readonly context: WorkbenchTerminalContext; readonly id: string; readonly kind: 'tabs' }
	| { readonly fileBar: WorkbenchFloatingFileBar; readonly id: string; readonly kind: 'file-bar' };

interface WorkbenchFloatingAreasProps {
	/** The shown Workspace's floating Areas of Tabs, oldest first. */
	readonly areas: readonly WorkbenchTerminalContext[];
	/** The shown Workspace's File Bar while it floats and shows in this window; null otherwise. */
	readonly fileBar: WorkbenchFloatingFileBar | null;
	/**
	 * Another picture in picture, which no card covers: its corner's cards stand past it, in one
	 * column with it, and every other card that would meet it does too.
	 */
	readonly beside: WorkbenchFloatingAreasBeside | null;
	/**
	 * A layer over the whole Workbench, above the file overlay, where the cards stand while `beside`
	 * shows, so that a card with no room left shows over it too.
	 */
	readonly lift: HTMLElement | null;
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

/** A card to draw, at its corner. */
interface FloatingAreaPipEntry {
	readonly corner: WorkbenchFloatingAreaCorner;
	readonly id: string;
	readonly node: React.ReactNode;
}

const NO_PIP_PLACES: ReadonlyMap<string, FloatingPipPlace> = new Map();

/**
 * Where the cards stand, and how far the terminal area lies from the top left corner of the layer
 * above the file overlay while they stand there; null while they stand in the terminal area.
 */
interface FloatingAreaPipLayout {
	readonly lifted: { readonly left: number; readonly top: number } | null;
	readonly places: ReadonlyMap<string, FloatingPipPlace>;
}

const NO_PIP_LAYOUT: FloatingAreaPipLayout = { lifted: null, places: NO_PIP_PLACES };

/** A card, which names its window. */
const PIP_SELECTOR = '[data-slot="workbench-floating-pip"]';

/** A card's first row, which names what its window shows. */
const PIP_TITLE_SELECTOR = '[data-slot="workbench-floating-pip-title"]';

function pixels(value: string): number {
	const parsed = Number.parseFloat(value);
	return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Where the cards drawn in `layer`, the terminal area's floating windows, or in `lift` stand, each
 * as large as it draws, beside `beside`; the layer's padding and gap are how far they keep from its
 * edges and from each other.
 */
function readPipPlaces(
	layer: HTMLElement | null,
	lift: HTMLElement | null,
	beside: WorkbenchFloatingAreasBeside | null,
	pips: readonly FloatingAreaPipEntry[],
): ReadonlyMap<string, FloatingPipPlace> {
	const view = layer?.ownerDocument.defaultView;
	if (layer === null || !view || pips.length === 0) return NO_PIP_PLACES;
	const sizes = new Map<string, { head: number; height: number; width: number }>();
	for (const scope of lift === null ? [layer] : [layer, lift]) {
		for (const card of scope.querySelectorAll(PIP_SELECTOR)) {
			const id = card.getAttribute('data-floating-window-id');
			if (id === null) continue;
			const box = card.getBoundingClientRect();
			const title = card.querySelector(PIP_TITLE_SELECTOR)?.getBoundingClientRect();
			sizes.set(id, {
				// The name's row, with as much room below it as above.
				head:
					title === undefined
						? box.height
						: Math.min(box.height, 2 * (title.top - box.top) + title.height),
				height: box.height,
				width: box.width,
			});
		}
	}
	const cards = pips.flatMap(({ corner, id }) => {
		const size = sizes.get(id);
		return size === undefined ? [] : [{ corner, id, ...size }];
	});
	const frame = layer.getBoundingClientRect();
	const style = view.getComputedStyle(layer);
	return placeFloatingPips(
		cards,
		{
			gap: pixels(style.rowGap),
			height: layer.clientHeight,
			inset: pixels(style.paddingTop),
			width: layer.clientWidth,
		},
		beside === null
			? null
			: {
					box: {
						...beside.box,
						left: beside.box.left - frame.left,
						top: beside.box.top - frame.top,
					},
					corner: beside.corner,
				},
	);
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
	fileBar,
	lift,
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
	// The File Bar's window stands with the others, the newest.
	const floatingWindows: readonly FloatingWindow[] = [
		...areas.map((context) => ({
			context,
			id: context.terminalContextId,
			kind: 'tabs' as const,
		})),
		...(fileBar === null ? [] : [{ fileBar, id: fileBar.id, kind: 'file-bar' as const }]),
	];
	// A window keeps the mode it first appeared with.
	React.useLayoutEffect(() => {
		modes.adopt(floatingWindows.map(({ id }) => id));
	});
	const corners = React.useSyncExternalStore(modes.subscribe, modes.getCorners, modes.getCorners);
	const places = React.useSyncExternalStore(
		placeStore.subscribe,
		placeStore.getSnapshot,
		placeStore.getSnapshot,
	);
	const [drag, setDrag] = React.useState<FloatingAreaDrag | null>(null);
	const [container, setContainer] = React.useState<HTMLDivElement | null>(null);
	// The terminal area's size, read before the first paint and again as it changes, which a resize
	// observer hears after layout and before paint, so the cards move before that frame shows.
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
		const observer = new ownerWindow.ResizeObserver(() => flushSync(read));
		observer.observe(container);
		return () => {
			observer.disconnect();
		};
	}, [container]);
	// While a drag runs, the cards let it through to the places beneath.
	const drags = runningPointerDrags(document);
	const dragRuns = React.useSyncExternalStore(drags.subscribe, drags.runs, drags.runs);
	useFloatingAreasOverDividers(container);
	const { keep } = placeStore;
	const kept = new Map(places.map((place) => [place.id, place]));
	// Windows shown as windows; one with no kept place yet opens clear of the ones standing there.
	const standing = floatingWindows
		.map(({ id }) => id)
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
	const shrink = (window: FloatingWindow): void => {
		if (window.kind === 'tabs') onShrink(window.id);
		else window.fileBar.shrink();
	};
	// A window closes with all its Tabs; the File Bar's hides in this window instead.
	const closeOf = (window: FloatingWindow) =>
		window.kind === 'tabs'
			? {
					destructive: true,
					label: intl.formatMessage(workbenchMessages.floatingWindowClose),
					run: () => onClose(window.id),
				}
			: {
					destructive: false,
					label: intl.formatMessage(fileBarMessages.hideFileBar),
					run: window.fileBar.hide,
				};
	// A window's menu: how it shows, its own rows, then its Close.
	const windowMenu = (
		window: FloatingWindow,
		expanded: boolean,
	): readonly WorkbenchActionMenuEntry[] => {
		const { id } = window;
		const own = window.kind === 'tabs' ? menuEntries(id) : window.fileBar.menuEntries;
		const close = closeOf(window);
		return [
			{
				icon: 'picture-in-picture',
				id: 'pip',
				kind: 'command',
				label: intl.formatMessage(workbenchMessages.floatingWindowPip),
				onSelect: () => shrink(window),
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
				destructive: close.destructive,
				icon: 'close',
				id: 'close',
				kind: 'command',
				label: close.label,
				onSelect: close.run,
			},
		];
	};
	const windows: React.ReactNode[] = [];
	const pips: FloatingAreaPipEntry[] = [];
	for (const [index, window] of floatingWindows.entries()) {
		const { id } = window;
		const mode = shownModes.get(id) ?? modes.modeOf(id);
		const close = closeOf(window);
		if (mode === 'pip') {
			pips.push({
				corner: corners.get(id) ?? 'bottom-right',
				id,
				node:
					window.kind === 'tabs' ? (
						<FloatingAreaPip
							agentStatuses={agentStatuses}
							area={container}
							context={window.context}
							lastLines={lastLines}
							onClose={close.run}
							onMove={(to) => modes.moveCorner(id, to)}
							onRestore={() => onRestore(id)}
						/>
					) : (
						<FloatingPipCard
							agentStatus={undefined}
							area={container}
							closeLabel={close.label}
							count={1}
							detail={window.fileBar.detail}
							id={id}
							lastLine={null}
							name={intl.formatMessage(fileBarMessages.label)}
							onClose={close.run}
							onMove={(to) => modes.moveCorner(id, to)}
							onRestore={window.fileBar.restore}
							terminalContextId={undefined}
						/>
					),
			});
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
				data-floating-window-id={id}
				data-mode={mode}
				data-slot='workbench-floating-window'
				data-terminal-context-id={window.kind === 'tabs' ? id : undefined}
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
						{window.kind === 'tabs' ? (
							<div className={styles['tabRow']}>{renderTabRow(window.context)}</div>
						) : (
							<div className={styles['title']}>{intl.formatMessage(fileBarMessages.label)}</div>
						)}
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
									entries={windowMenu(window, expanded)}
								/>
							</DropdownMenu>
							<Button
								aria-label={intl.formatMessage(workbenchMessages.floatingWindowPip)}
								onClick={() => shrink(window)}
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
							<Button aria-label={close.label} onClick={close.run} size='icon-sm' variant='ghost'>
								<ProductIcon name='close' />
							</Button>
						</div>
					</ContextMenuTrigger>
					<WorkbenchActionContextMenuContent entries={windowMenu(window, expanded)} />
				</ContextMenu>
				<div className={styles['body']}>
					{window.kind === 'tabs' ? renderBody(window.context) : window.fileBar.body}
				</div>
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
	// The cards in one run for each corner, in the order the corners first hold one, as the keys
	// reach them.
	const shownPips = [...new Set(pips.map(({ corner }) => corner))].flatMap((corner) =>
		pips.filter((pip) => pip.corner === corner),
	);
	// Where each card stands, placed once the cards are drawn, before they show, and again as their
	// corners, their sizes, the other picture in picture or the terminal area change. A resize
	// observer hears a card's new size after layout and before paint, so the cards move in the frame
	// it changes in.
	const pipKey = shownPips.map(({ corner, id }) => `${corner} ${id}`).join(' ');
	const [pipLayout, setPipLayout] = React.useState(NO_PIP_LAYOUT);
	const placePips = useMemoizedFn(() => {
		const cardPlaces = readPipPlaces(container, lift, beside, shownPips);
		// While the overlay's own picture in picture shows, the cards stand above it.
		const frame = container?.getBoundingClientRect();
		const base = beside === null ? undefined : lift?.getBoundingClientRect();
		const lifted =
			cardPlaces.size === 0 || frame === undefined || base === undefined
				? null
				: { left: frame.left - base.left, top: frame.top - base.top };
		setPipLayout((current) =>
			sameFloatingPipPlaces(current.places, cardPlaces) &&
			current.lifted?.left === lifted?.left &&
			current.lifted?.top === lifted?.top
				? current
				: { lifted, places: cardPlaces },
		);
	});
	React.useLayoutEffect(() => {
		placePips();
	}, [beside, container, lift, measure, pipKey, placePips]);
	const { lifted, places: pipPlaces } = pipLayout;
	const liftedNow = lifted !== null;
	React.useEffect(() => {
		const ownerWindow = container?.ownerDocument.defaultView;
		const scope = liftedNow ? lift : container;
		if (scope === null || !ownerWindow || pipKey === '') return undefined;
		const observer = new ownerWindow.ResizeObserver(() => flushSync(placePips));
		for (const card of scope.querySelectorAll(PIP_SELECTOR)) observer.observe(card);
		return () => {
			observer.disconnect();
		};
	}, [container, lift, liftedNow, pipKey, placePips]);
	// The cards over the others come last, from the top down, so each is drawn above those that
	// found room and above those over the others higher up.
	const overAt = (id: string): number | null => {
		const place = pipPlaces.get(id);
		return place?.over === true ? place.top : null;
	};
	const orderedPips = [
		...shownPips.filter(({ id }) => overAt(id) === null),
		...shownPips
			.filter(({ id }) => overAt(id) !== null)
			.sort((first, second) => (overAt(first.id) ?? 0) - (overAt(second.id) ?? 0)),
	];
	const pipSlots = orderedPips.map(({ id, node }) => {
		const place = pipPlaces.get(id);
		return (
			<div
				className={styles['pipSlot']}
				data-over={place?.over === true || undefined}
				key={id}
				style={{
					'--ob-comp-workbench-floating-pip-block-start': `${(place?.top ?? 0) + (lifted?.top ?? 0)}px`,
					'--ob-comp-workbench-floating-pip-inline-start': `${(place?.left ?? 0) + (lifted?.left ?? 0)}px`,
				}}
			>
				{node}
			</div>
		);
	});
	return (
		<div
			className={styles['root']}
			data-drag-through={dragRuns || undefined}
			data-slot='workbench-floating-areas'
			ref={setContainer}
		>
			{windows}
			{lifted === null || lift === null
				? pipSlots
				: createPortal(
						<div
							className={styles['lift']}
							data-drag-through={dragRuns || undefined}
							data-workbench-focus-region='terminal'
						>
							{pipSlots}
						</div>,
						lift,
					)}
		</div>
	);
}
