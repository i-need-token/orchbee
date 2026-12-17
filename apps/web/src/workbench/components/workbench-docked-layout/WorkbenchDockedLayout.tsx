import {
	ResizableHandle,
	ResizablePanel,
	ResizablePanelGroup,
	type ResizablePanelGroupHandle,
	type ResizablePanelHandle,
} from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchDockedArea } from '../../../project-workspace';
import {
	fileBarEdge,
	findFileBarSplit,
	holdsFileBar,
	minimumDockedSize,
	splitPlaces,
	WORKBENCH_LAYOUT_PLACE,
	type WorkbenchDockedAreaPlace,
} from '../../model/workbench-docked-layout';
import { WORKBENCH_RESIZE_TARGET_SIZE_PX } from '../../model/workbench-resize-target';
import styles from './WorkbenchDockedLayout.module.css';

type WorkbenchDockedSplit = Extract<WorkbenchDockedArea, { readonly kind: 'split' }>;
type GroupLayoutChanged = NonNullable<
	React.ComponentProps<typeof ResizablePanelGroup>['onLayoutChanged']
>;

/** The File Bar while it docks in the layout, at the width this window keeps for it. */
interface WorkbenchDockedFileBarColumn {
	readonly defaultSize: string;
	/** The divider between it and its neighbor side by side. */
	readonly handle: React.ReactNode;
	readonly id: string;
	readonly maxSize: string;
	readonly minSize: string;
	readonly onResize: NonNullable<React.ComponentProps<typeof ResizablePanel>['onResize']>;
	readonly panelReference: React.RefObject<ResizablePanelHandle | null>;
	/** Its landmark, with a top row for the edges it reaches. */
	readonly renderContent: (place: WorkbenchDockedAreaPlace) => React.ReactNode;
	/** The least its neighbor side by side keeps beside it. */
	readonly terminalAreaMinSize: string;
}

/** The File Bar's place in the layout, which this window shows or hides. */
export interface WorkbenchDockedFileBar {
	/**
	 * Takes the group it shares with its neighbor side by side, also while it does not dock: another
	 * one as the Areas it stands beside fold or unfold.
	 */
	readonly areaReference: (element: HTMLDivElement | null) => void;
	/** Present while it docks; absent while this window hides it or it steps aside. */
	readonly column: WorkbenchDockedFileBarColumn | null;
	readonly onLayoutChanged: GroupLayoutChanged;
}

/** The group the File Bar and its neighbor share has no layout of its own to follow without it. */
const ignoreLayout: GroupLayoutChanged = () => undefined;

/**
 * A part of a split, which takes its share of the room, or where `column` is given, the width this
 * window keeps for the File Bar, whatever the room.
 */
function SplitPanel({
	children,
	column,
	hidden,
	id,
	minSize,
}: {
	readonly children: React.ReactNode;
	readonly column: WorkbenchDockedFileBarColumn | null;
	readonly hidden?: boolean;
	readonly id: string;
	readonly minSize?: number | string | undefined;
}): React.ReactNode {
	return (
		<ResizablePanel
			defaultSize={column?.defaultSize}
			groupResizeBehavior={column === null ? undefined : 'preserve-pixel-size'}
			hidden={hidden}
			id={id}
			maxSize={column?.maxSize}
			minSize={column?.minSize ?? minSize}
			onResize={column?.onResize}
			panelRef={column?.panelReference}
		>
			{children}
		</ResizablePanel>
	);
}

/**
 * A group's element, which the File Bar takes while it stands beside its neighbor in that group. The
 * group stays mounted as that changes, so a ref handed to the panel group would miss it.
 */
function useFileBarGroup(
	areaReference: WorkbenchDockedFileBar['areaReference'] | undefined,
): React.RefObject<HTMLDivElement | null> {
	const groupElement = React.useRef<HTMLDivElement>(null);
	React.useLayoutEffect(() => {
		if (areaReference === undefined) return undefined;
		areaReference(groupElement.current);
		return () => areaReference(null);
	}, [areaReference]);
	return groupElement;
}

interface WorkbenchDockedLayoutProps {
	/** Null where the window offers no File Bar. */
	readonly fileBar: WorkbenchDockedFileBar | null;
	/**
	 * The docked Areas of Tabs this window leaves out, as one maximized over the others does; the rest
	 * of the layout takes their room.
	 */
	readonly hiddenAreas: ReadonlySet<string>;
	/**
	 * What lies over the docked Areas below their top row, as the floating windows do, and stays as the
	 * Areas change; it covers a File Bar between Areas, never one at the layout's end.
	 */
	readonly layer: React.ReactNode;
	readonly layout: WorkbenchDockedArea;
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

type RenderNode = (node: WorkbenchDockedArea, place: WorkbenchDockedAreaPlace) => React.ReactNode;
type ShowsNode = (node: WorkbenchDockedArea) => boolean;

/**
 * A Workspace's docked Areas as its layout splits the window's space between them: each Area of Tabs
 * with its Tab row, and the File Bar at the width this window keeps for it. A divider between two
 * Areas shows their shares.
 */
export function WorkbenchDockedLayout({
	fileBar,
	hiddenAreas,
	layer,
	layout,
	renderArea,
	resizeSplit,
}: WorkbenchDockedLayoutProps): React.ReactNode {
	const fileBarShown = (fileBar?.column ?? null) !== null;
	const fileBarSplit = findFileBarSplit(layout, hiddenAreas);
	// Whether a part of the layout shows anything, which its neighbor takes the room of while it does not.
	const shows: ShowsNode = (node) => {
		switch (node.kind) {
			case 'tabs':
				return !hiddenAreas.has(node.terminalContextId);
			case 'file-bar':
				return fileBarShown;
			case 'split':
				return shows(node.first) || shows(node.second);
		}
	};
	// The layer lies over the Areas beside a File Bar at the layout's end, else over the whole layout.
	const wrapRegion = (content: React.ReactNode): React.ReactNode => (
		<div className={styles['region']} data-slot='workbench-docked-region'>
			{content}
			{layer}
		</div>
	);
	const renderNode: RenderNode = (node, place) => {
		switch (node.kind) {
			case 'tabs':
				return hiddenAreas.has(node.terminalContextId)
					? null
					: renderArea(node.terminalContextId, place);
			case 'file-bar':
				return fileBar?.column?.renderContent(place) ?? null;
			case 'split':
				return holdsFileBar(node) && node.orientation === 'horizontal' ? (
					<FileBarSplit
						beside={fileBarSplit?.split === node}
						fileBar={fileBar}
						key={node.splitId}
						place={place}
						renderNode={renderNode}
						split={node}
						wrapNeighbor={node === layout ? wrapRegion : undefined}
					/>
				) : (
					<AreaSplit
						fileBar={fileBarSplit?.split === node ? fileBar : null}
						fileBarSide={fileBarSplit?.side ?? null}
						hiddenAreas={hiddenAreas}
						key={node.splitId}
						place={place}
						renderNode={renderNode}
						resizeSplit={resizeSplit}
						shows={shows}
						split={node}
					/>
				);
		}
	};
	const tree = renderNode(layout, WORKBENCH_LAYOUT_PLACE);
	return fileBarEdge(layout) === null ? wrapRegion(tree) : tree;
}

/**
 * The File Bar and its neighbor side by side, where the File Bar keeps the width this window gives
 * it, as it always has. Without the File Bar the neighbor takes the whole space in the same place, so
 * what it shows stays mounted; while the neighbor shows no Area, the File Bar does, at the width the
 * split around them gives it.
 */
function FileBarSplit({
	beside,
	fileBar,
	place,
	renderNode,
	split,
	wrapNeighbor,
}: {
	/** Whether the neighbor shows an Area; where every one there folds, the File Bar stands alone. */
	readonly beside: boolean;
	readonly fileBar: WorkbenchDockedFileBar | null;
	readonly place: WorkbenchDockedAreaPlace;
	readonly renderNode: RenderNode;
	readonly split: WorkbenchDockedSplit;
	readonly wrapNeighbor: ((content: React.ReactNode) => React.ReactNode) | undefined;
}): React.ReactNode {
	const groupElement = useFileBarGroup(beside ? fileBar?.areaReference : undefined);
	const column = fileBar?.column ?? null;
	const alone = column !== null && !beside;
	const fileBarFirst = split.first.kind === 'file-bar';
	const [firstPlace, secondPlace] = splitPlaces(place, 'horizontal');
	let fileBarPlace = place;
	if (!alone) fileBarPlace = fileBarFirst ? firstPlace : secondPlace;
	// Without the File Bar beside it, the neighbor reaches the edge the File Bar would take.
	let neighborPlace = place;
	if (column !== null) neighborPlace = fileBarFirst ? secondPlace : firstPlace;
	const neighbor = renderNode(fileBarFirst ? split.second : split.first, neighborPlace);
	const fileBarPanel =
		column === null ? null : (
			<SplitPanel column={alone ? null : column} id={column.id}>
				{column.renderContent(fileBarPlace)}
			</SplitPanel>
		);
	return (
		<ResizablePanelGroup
			disableCursor
			elementRef={groupElement}
			onLayoutChanged={(beside ? fileBar?.onLayoutChanged : undefined) ?? ignoreLayout}
			orientation='horizontal'
			resizeTargetMinimumSize={WORKBENCH_RESIZE_TARGET_SIZE_PX}
		>
			{column === null || !fileBarFirst ? null : (
				<>
					{fileBarPanel}
					{alone ? null : column.handle}
				</>
			)}
			{alone ? null : (
				<ResizablePanel id='terminal-area' minSize={column?.terminalAreaMinSize}>
					{wrapNeighbor === undefined ? neighbor : wrapNeighbor(neighbor)}
				</ResizablePanel>
			)}
			{column === null || fileBarFirst ? null : (
				<>
					{alone ? null : column.handle}
					{fileBarPanel}
				</>
			)}
		</ResizablePanelGroup>
	);
}

/** A share closer than this to the layout's own is the same. */
const RATIO_TOLERANCE = 0.0005;

/**
 * The least room a part of a split keeps along it while both parts show, in pixels, the Areas this
 * window leaves out left out.
 */
function minimumAlong(
	node: WorkbenchDockedArea,
	orientation: WorkbenchDockedSplit['orientation'],
	hiddenAreas: ReadonlySet<string>,
): number | undefined {
	const size = minimumDockedSize(node, hiddenAreas);
	if (size === null) return undefined;
	return orientation === 'horizontal' ? size.width : size.height;
}

/**
 * Two parts by their shares, which a drag or the keys on the divider between them change for every
 * window. A part that shows nothing gives its neighbor the whole space: the File Bar above or below an
 * Area while this window does not dock it, or Areas a maximized one covers or this window folds. The
 * divider keeps to the layout's share as the room changes, wherever a narrower room moved it. A part
 * beside the other that shows the File Bar alone, as where the Areas it stood beside fold, keeps the
 * File Bar's own width instead, whose divider then stands between the two.
 */
function AreaSplit({
	fileBar,
	fileBarSide,
	hiddenAreas,
	place,
	renderNode,
	resizeSplit,
	shows,
	split,
}: {
	/** Present where the File Bar stands beside the Areas shown in this split, docked or not. */
	readonly fileBar: WorkbenchDockedFileBar | null;
	readonly fileBarSide: 'left' | 'right' | null;
	readonly hiddenAreas: ReadonlySet<string>;
	readonly place: WorkbenchDockedAreaPlace;
	readonly renderNode: RenderNode;
	readonly resizeSplit: WorkbenchDockedLayoutProps['resizeSplit'];
	readonly shows: ShowsNode;
	readonly split: WorkbenchDockedSplit;
}): React.ReactNode {
	const column = fileBar?.column ?? null;
	const groupElement = useFileBarGroup(fileBar?.areaReference);
	const groupReference = React.useRef<ResizablePanelGroupHandle | null>(null);
	// Counts the shares the layout refused, each of which returns the divider to the layout's share.
	const [refusals, setRefusals] = React.useState(0);
	const firstId = `${split.splitId}:first`;
	const secondId = `${split.splitId}:second`;
	const [firstPlace, secondPlace] = splitPlaces(place, split.orientation);
	let hidden: 'first' | 'second' | null = null;
	if (!shows(split.first)) hidden = 'first';
	else if (!shows(split.second)) hidden = 'second';
	let firstShare = split.ratio * 100;
	if (hidden !== null) firstShare = hidden === 'first' ? 0 : 100;
	const resizable = resizeSplit !== undefined && hidden === null && column === null;
	const firstMinimum = resizable
		? minimumAlong(split.first, split.orientation, hiddenAreas)
		: undefined;
	const secondMinimum = resizable
		? minimumAlong(split.second, split.orientation, hiddenAreas)
		: undefined;
	const fileBarPanel = column?.panelReference;
	const fileBarSize = column?.defaultSize;
	React.useLayoutEffect(() => {
		const group = groupReference.current;
		const element = groupElement.current;
		if (group === null || element === null) return undefined;
		// The File Bar follows the room itself once it has its width here.
		if (fileBarPanel !== undefined && fileBarSize !== undefined) {
			fileBarPanel.current?.resize(fileBarSize);
			return undefined;
		}
		const restore = () => group.setLayout({ [firstId]: firstShare, [secondId]: 100 - firstShare });
		restore();
		// A room too narrow for both parts' least sizes moves the divider; the share comes back with the
		// room, a frame later, once the group has measured its parts' least sizes in the new room.
		if (typeof ResizeObserver !== 'function') return undefined;
		let frame = 0;
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(restore);
		});
		observer.observe(element);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [
		fileBarPanel,
		fileBarSize,
		firstId,
		firstMinimum,
		firstShare,
		groupElement,
		refusals,
		secondId,
		secondMinimum,
	]);
	const onLayoutChanged: GroupLayoutChanged = (layout, meta) => {
		const share = layout[firstId];
		if (share === undefined) return;
		if (column !== null) {
			const fileBarShare = fileBarSide === 'left' ? share : 100 - share;
			fileBar?.onLayoutChanged({ [column.id]: fileBarShare }, meta);
			return;
		}
		if (!resizable || !meta.isUserInteraction) return;
		const ratio = share / 100;
		if (Math.abs(ratio - split.ratio) < RATIO_TOLERANCE) return;
		void resizeSplit(split.splitId, split.ratio, ratio).then((taken) => {
			if (!taken) setRefusals((count) => count + 1);
		});
	};
	return (
		<ResizablePanelGroup
			defaultLayout={{ [firstId]: firstShare, [secondId]: 100 - firstShare }}
			disableCursor
			disabled={!resizable && column === null}
			elementRef={groupElement}
			groupRef={groupReference}
			// A group takes its panels' new limits a render late, and the size set here would meet the old
			// ones; under another id it takes them at once.
			id={column === null ? split.splitId : `${split.splitId}:${column.id}`}
			onLayoutChanged={onLayoutChanged}
			orientation={split.orientation}
			resizeTargetMinimumSize={WORKBENCH_RESIZE_TARGET_SIZE_PX}
		>
			<SplitPanel
				column={fileBarSide === 'left' ? column : null}
				hidden={hidden === 'first'}
				id={firstId}
				minSize={column?.terminalAreaMinSize ?? firstMinimum}
			>
				{renderNode(split.first, hidden === 'second' ? place : firstPlace)}
			</SplitPanel>
			{column?.handle ?? (
				<ResizableHandle
					className={styles['divider']}
					data-resizable={resizable || undefined}
					disableDoubleClick
					disabled={!resizable}
					hidden={hidden !== null}
				/>
			)}
			<SplitPanel
				column={fileBarSide === 'right' ? column : null}
				hidden={hidden === 'second'}
				id={secondId}
				minSize={column?.terminalAreaMinSize ?? secondMinimum}
			>
				{renderNode(split.second, hidden === 'first' ? place : secondPlace)}
			</SplitPanel>
		</ResizablePanelGroup>
	);
}
