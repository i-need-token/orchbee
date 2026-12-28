import {
	ResizableHandle,
	ResizablePanel,
	ResizablePanelGroup,
	type ResizablePanelGroupHandle,
	type ResizablePanelHandle,
} from '@orchbee/ui/components';
import * as React from 'react';
import { createPortal } from 'react-dom';

import { LastingElements, LastingElementsRest } from '../../../lasting-elements';
import type { WorkbenchDockedArea } from '../../../project-workspace';
import {
	fileBarEdge,
	findFileBarSplit,
	holdsFileBar,
	listDockedAreaPlaces,
	minimumDockedSize,
	showsDockedArea,
	type WorkbenchDockedAreaPlace,
} from '../../model/workbench-docked-layout';
import { WORKBENCH_GROUND_RESIZE_TARGET_SIZE_PX } from '../../model/workbench-resize-target';
import { captureDividerPointer } from '../../utils/captureDividerPointer';
import styles from './WorkbenchDockedLayout.module.css';

type WorkbenchDockedSplit = Extract<WorkbenchDockedArea, { readonly kind: 'split' }>;
type GroupLayoutChanged = NonNullable<
	React.ComponentProps<typeof ResizablePanelGroup>['onLayoutChanged']
>;

/** The File Bar while it docks in the layout, at the width this window keeps for it. */
interface WorkbenchDockedFileBarColumn {
	/** Its place, which takes its landmark wherever the layout holds it. */
	readonly content: React.ReactNode;
	readonly defaultSize: string;
	/** Names the divider between it and its neighbor side by side. */
	readonly dividerLabel: string;
	readonly id: string;
	/** Its least width, in pixels. */
	readonly minSize: number;
	/** The least width its neighbor side by side keeps beside it, in pixels. */
	readonly neighborMinSize: number | undefined;
	readonly onDividerDoubleClick: () => void;
	readonly onDividerKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
	readonly onResize: NonNullable<React.ComponentProps<typeof ResizablePanel>['onResize']>;
	readonly panelReference: React.RefObject<ResizablePanelHandle | null>;
}

/** The File Bar's place in the layout, which this window shows or hides. */
export interface WorkbenchDockedFileBar {
	/** Takes the group it shares with its neighbor side by side, also while it does not dock. */
	readonly areaReference: (element: HTMLDivElement | null) => void;
	/** Present while it docks; absent while this window hides it or it steps aside. */
	readonly column: WorkbenchDockedFileBarColumn | null;
	readonly onLayoutChanged: GroupLayoutChanged;
}

/** The group the File Bar and its neighbor share has no layout of its own to follow without it. */
const ignoreLayout: GroupLayoutChanged = () => undefined;

/**
 * Keys the split with the File Bar at the layout's end in every layout: a Workspace's first Area
 * beside the docked one gives that split an identity, its last one takes it away, and what lies over
 * the Areas stays mounted through both.
 */
const LAYOUT_END_KEY = 'layout-end';

interface WorkbenchDockedLayoutProps {
	/** Whether the rail, or the docked Sidebar after it, stands at the layout's start, where the window's side would be. */
	readonly besideRail: boolean;
	/** Null where the window offers no File Bar. */
	readonly fileBar: WorkbenchDockedFileBar | null;
	/**
	 * The docked Areas of Tabs this window leaves out, as one maximized over the others does; the rest
	 * of the layout takes their room.
	 */
	readonly hiddenAreas: ReadonlySet<string>;
	/**
	 * What lies over the docked Areas below their top row, as the floating window does, and stays as the
	 * Areas change; it covers a File Bar between Areas, never one at the layout's end.
	 */
	readonly layer: React.ReactNode;
	readonly layout: WorkbenchDockedArea;
	/**
	 * Whether one place alone is raised among several: the active Tab of the row that is marked, or,
	 * while the keys act on nothing of the docked Areas, that of the open floating window over them or
	 * the toggle of the File Bar's current view. Every other docked row's active Tab lies flat.
	 */
	readonly raisesOne: boolean;
	readonly renderArea: (
		terminalContextId: string,
		place: WorkbenchDockedAreaPlace,
	) => React.ReactNode;
	/**
	 * Sends a divider's new share for the first of its two parts and answers whether the layout took
	 * it; absent where dividers between Areas do not move.
	 */
	readonly resizeSplit:
		| ((splitId: string, previousRatio: number, ratio: number) => Promise<boolean>)
		| undefined;
}

type RenderNode = (node: WorkbenchDockedArea) => React.ReactNode;
type ShowsNode = (node: WorkbenchDockedArea) => boolean;

/**
 * A Workspace's docked Areas as its layout splits the window's space between them: each Area of Tabs
 * with its Tab row, and the File Bar at the width this window keeps for it. A divider between two
 * Areas shows their shares. An Area stays mounted as the layout changes around it or moves it.
 */
export function WorkbenchDockedLayout({
	besideRail,
	fileBar,
	hiddenAreas,
	layer,
	layout,
	raisesOne,
	renderArea,
	resizeSplit,
}: WorkbenchDockedLayoutProps): React.ReactNode {
	const fileBarShown = (fileBar?.column ?? null) !== null;
	const fileBarSplit = findFileBarSplit(layout, hiddenAreas);
	const shows: ShowsNode = (node) => showsDockedArea(node, hiddenAreas, fileBarShown);
	const areas = listDockedAreaPlaces(layout, hiddenAreas, fileBarShown);
	// Each docked Area stands in an element of its own, which moves to the place the layout has for it.
	const [surfaces] = React.useState(() => new LastingElements<string>());
	React.useLayoutEffect(() => {
		surfaces.retain(new Set(areas.map(({ terminalContextId }) => terminalContextId)));
	});
	// The end of the layout where the docked File Bar stands beside every Area; null where it stands
	// among them or does not dock.
	const fileBarEnd = fileBarShown ? fileBarEdge(layout) : null;
	// The Areas start at the Sidebar's edge unless the docked File Bar stands between the two.
	const areasBesideRail = besideRail && fileBarEnd !== 'left';
	// The layer lies over the Areas beside a File Bar at the layout's end, else over the whole layout.
	const wrapRegion = (content: React.ReactNode): React.ReactNode => (
		<div
			className={styles['region']}
			data-beside-file-bar={fileBarEnd ?? undefined}
			data-beside-rail={areasBesideRail || undefined}
			data-raises-one={raisesOne || undefined}
			data-slot='workbench-docked-region'
		>
			{content}
			{layer}
		</div>
	);
	const renderNode: RenderNode = (node) => {
		switch (node.kind) {
			case 'tabs':
				return hiddenAreas.has(node.terminalContextId) ? null : (
					<div
						className={styles['areaPlace']}
						key={node.terminalContextId}
						ref={surfaces.of(node.terminalContextId).standIn}
					/>
				);
			case 'file-bar':
				return fileBar?.column?.content ?? null;
			case 'split':
				return holdsFileBar(node) && node.orientation === 'horizontal' ? (
					<FileBarSplit
						beside={fileBarSplit?.split === node}
						besideRail={besideRail}
						fileBar={fileBar}
						key={node === layout ? LAYOUT_END_KEY : node.splitId}
						renderNode={renderNode}
						split={node}
						wrapNeighbor={node === layout ? wrapRegion : undefined}
					/>
				) : (
					<AreaSplit
						fileBarMinimumWidth={fileBar?.column?.minSize ?? null}
						key={node.splitId}
						renderNode={renderNode}
						resizeSplit={resizeSplit}
						shows={shows}
						split={node}
					/>
				);
		}
	};
	const tree = renderNode(layout);
	return (
		<>
			{fileBarEdge(layout) === null ? wrapRegion(tree) : tree}
			<LastingElementsRest elements={surfaces} />
			{/* After every place, so what an Area shows starts in the document. */}
			{areas.map(({ place, terminalContextId }) =>
				createPortal(
					renderArea(terminalContextId, place),
					surfaces.of(terminalContextId).element,
					terminalContextId,
				),
			)}
		</>
	);
}

/**
 * The File Bar and its neighbor side by side, where the File Bar keeps the width this window gives
 * it, as it always has. Without the File Bar the neighbor takes the whole space in the same place, so
 * what it shows stays mounted. At the layout's end the File Bar stands beside the Areas' region, and
 * keeps from the window's side and foot what that region keeps, so its sheet stands where an Area's
 * would; the divider between the two is the one between two Areas.
 */
function FileBarSplit({
	beside,
	besideRail,
	fileBar,
	renderNode,
	split,
	wrapNeighbor,
}: {
	/** Whether the neighbor shows an Area; where a maximized one elsewhere covers it, it does not. */
	readonly beside: boolean;
	/** Whether the rail, or the docked Sidebar after it, stands at the layout's start. */
	readonly besideRail: boolean;
	readonly fileBar: WorkbenchDockedFileBar | null;
	readonly renderNode: RenderNode;
	readonly split: WorkbenchDockedSplit;
	/** Wraps the neighbor in the Areas' region; present where the split is the whole layout. */
	readonly wrapNeighbor: ((content: React.ReactNode) => React.ReactNode) | undefined;
}): React.ReactNode {
	// The group stays mounted as it starts or stops showing an Area, so a ref handed to the panel group
	// would miss the change.
	const groupElement = React.useRef<HTMLDivElement>(null);
	const areaReference = beside ? fileBar?.areaReference : undefined;
	React.useLayoutEffect(() => {
		if (areaReference === undefined) return undefined;
		areaReference(groupElement.current);
		return () => areaReference(null);
	}, [areaReference]);
	const column = fileBar?.column ?? null;
	const fileBarFirst = split.first.kind === 'file-bar';
	const neighbor = renderNode(fileBarFirst ? split.second : split.first);
	// The end of the layout it stands at, where the window's side and foot are its own to keep from;
	// among the Areas their region keeps from them for it.
	let layoutEnd: 'left' | 'right' | undefined;
	if (wrapNeighbor !== undefined) layoutEnd = fileBarFirst ? 'left' : 'right';
	const fileBarPanel =
		column === null ? null : (
			<ResizablePanel
				defaultSize={column.defaultSize}
				groupResizeBehavior='preserve-pixel-size'
				id={column.id}
				minSize={column.minSize}
				onResize={column.onResize}
				panelRef={column.panelReference}
			>
				<div
					className={styles['fileBarColumn']}
					data-beside-rail={(besideRail && layoutEnd === 'left') || undefined}
					data-layout-end={layoutEnd}
					data-slot='workbench-docked-file-bar'
				>
					{column.content}
				</div>
			</ResizablePanel>
		);
	const divider =
		column === null ? null : (
			<ResizableHandle
				aria-label={column.dividerLabel}
				className={styles['divider']}
				data-resizable
				onDoubleClick={column.onDividerDoubleClick}
				onKeyDown={column.onDividerKeyDown}
				onPointerDown={captureDividerPointer}
			/>
		);
	return (
		<ResizablePanelGroup
			disableCursor
			elementRef={groupElement}
			onLayoutChanged={fileBar?.onLayoutChanged ?? ignoreLayout}
			orientation='horizontal'
			resizeTargetMinimumSize={WORKBENCH_GROUND_RESIZE_TARGET_SIZE_PX}
		>
			{fileBarFirst ? (
				<>
					{fileBarPanel}
					{divider}
				</>
			) : null}
			<ResizablePanel id='terminal-area' minSize={column?.neighborMinSize}>
				{wrapNeighbor === undefined ? neighbor : wrapNeighbor(neighbor)}
			</ResizablePanel>
			{fileBarFirst ? null : (
				<>
					{divider}
					{fileBarPanel}
				</>
			)}
		</ResizablePanelGroup>
	);
}

/** A share closer than this to the layout's own is the same. */
const RATIO_TOLERANCE = 0.0005;

/** The least room a part of a split keeps along it while both parts show, in pixels. */
function minimumAlong(
	node: WorkbenchDockedArea,
	orientation: WorkbenchDockedSplit['orientation'],
	fileBarMinimumWidth: number | null,
): number | undefined {
	const size = minimumDockedSize(node, fileBarMinimumWidth);
	if (size === null) return undefined;
	return orientation === 'horizontal' ? size.width : size.height;
}

/**
 * Two parts by their shares, which a drag or the keys on the divider between them change for every
 * window. A part that shows nothing gives its neighbor the whole space: the File Bar above or below an
 * Area while this window does not dock it, or Areas a maximized one covers. A room too narrow for both
 * parts' least sizes is divided by those instead, so every Area stays in view, and the divider returns
 * to the layout's share with the room.
 */
function AreaSplit({
	fileBarMinimumWidth,
	renderNode,
	resizeSplit,
	shows,
	split,
}: {
	/** The least width of the File Bar; null while this window does not dock it. */
	readonly fileBarMinimumWidth: number | null;
	readonly renderNode: RenderNode;
	readonly resizeSplit: WorkbenchDockedLayoutProps['resizeSplit'];
	readonly shows: ShowsNode;
	readonly split: WorkbenchDockedSplit;
}): React.ReactNode {
	const groupReference = React.useRef<ResizablePanelGroupHandle | null>(null);
	const [groupElement, setGroupElement] = React.useState<HTMLDivElement | null>(null);
	// Counts the shares the layout refused, each of which returns the divider to the layout's share.
	const [refusals, setRefusals] = React.useState(0);
	const firstId = `${split.splitId}:first`;
	const secondId = `${split.splitId}:second`;
	let hidden: 'first' | 'second' | null = null;
	if (!shows(split.first)) hidden = 'first';
	else if (!shows(split.second)) hidden = 'second';
	let firstShare = split.ratio * 100;
	if (hidden !== null) firstShare = hidden === 'first' ? 0 : 100;
	const resizable = resizeSplit !== undefined && hidden === null;
	const minimumOf = (part: WorkbenchDockedArea): number | undefined =>
		resizable ? minimumAlong(part, split.orientation, fileBarMinimumWidth) : undefined;
	const firstMinimum = minimumOf(split.first);
	const secondMinimum = minimumOf(split.second);
	React.useLayoutEffect(() => {
		const group = groupReference.current;
		if (group === null) return undefined;
		const restore = () => group.setLayout({ [firstId]: firstShare, [secondId]: 100 - firstShare });
		restore();
		// The share comes back with the room a frame later, once the group has measured its parts' least
		// sizes in the new room.
		if (groupElement === null || typeof ResizeObserver !== 'function') return undefined;
		let frame = 0;
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(restore);
		});
		observer.observe(groupElement);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [firstId, firstMinimum, firstShare, groupElement, refusals, secondId, secondMinimum]);
	const onLayoutChanged: GroupLayoutChanged = (layout, meta) => {
		const first = layout[firstId];
		const second = layout[secondId];
		if (!resizable || !meta.isUserInteraction || first === undefined || second === undefined) {
			return;
		}
		// In a room too narrow for both parts' least sizes the two add up to more than the whole.
		const ratio = first / (first + second);
		if (Math.abs(ratio - split.ratio) < RATIO_TOLERANCE) return;
		void resizeSplit(split.splitId, split.ratio, ratio).then((taken) => {
			if (!taken) setRefusals((count) => count + 1);
		});
	};
	return (
		<ResizablePanelGroup
			defaultLayout={{ [firstId]: firstShare, [secondId]: 100 - firstShare }}
			disableCursor
			disabled={!resizable}
			elementRef={setGroupElement}
			groupRef={groupReference}
			id={split.splitId}
			onLayoutChanged={onLayoutChanged}
			orientation={split.orientation}
			resizeTargetMinimumSize={WORKBENCH_GROUND_RESIZE_TARGET_SIZE_PX}
		>
			<ResizablePanel hidden={hidden === 'first'} id={firstId} minSize={firstMinimum}>
				{renderNode(split.first)}
			</ResizablePanel>
			<ResizableHandle
				className={styles['divider']}
				data-resizable={resizable || undefined}
				disableDoubleClick
				disabled={!resizable}
				hidden={hidden !== null}
				onPointerDown={resizable ? captureDividerPointer : undefined}
			/>
			<ResizablePanel hidden={hidden === 'second'} id={secondId} minSize={secondMinimum}>
				{renderNode(split.second)}
			</ResizablePanel>
		</ResizablePanelGroup>
	);
}
