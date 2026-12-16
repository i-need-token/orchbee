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
	holdsFileBar,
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
	 * Takes the group it shares with its neighbor side by side, whose room decides whether it docks,
	 * also while it does not.
	 */
	readonly areaReference: React.Ref<HTMLDivElement | null>;
	/** Present while it docks; absent while this window hides it or it steps aside. */
	readonly column: WorkbenchDockedFileBarColumn | null;
	readonly onLayoutChanged: GroupLayoutChanged;
}

/** The group the File Bar and its neighbor share has no layout of its own to follow without it. */
const ignoreLayout: GroupLayoutChanged = () => undefined;

interface WorkbenchDockedLayoutProps {
	/** Null where the window offers no File Bar. */
	readonly fileBar: WorkbenchDockedFileBar | null;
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
}

type RenderNode = (node: WorkbenchDockedArea, place: WorkbenchDockedAreaPlace) => React.ReactNode;

/**
 * A Workspace's docked Areas as its layout splits the window's space between them: each Area of Tabs
 * with its Tab row, and the File Bar at the width this window keeps for it. A divider between two
 * Areas shows their shares.
 */
export function WorkbenchDockedLayout({
	fileBar,
	layer,
	layout,
	renderArea,
}: WorkbenchDockedLayoutProps): React.ReactNode {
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
				return renderArea(node.terminalContextId, place);
			case 'file-bar':
				return fileBar?.column?.renderContent(place) ?? null;
			case 'split':
				return holdsFileBar(node) && node.orientation === 'horizontal' ? (
					<FileBarSplit
						fileBar={fileBar}
						key={node.splitId}
						place={place}
						renderNode={renderNode}
						split={node}
						wrapNeighbor={node === layout ? wrapRegion : undefined}
					/>
				) : (
					<AreaSplit
						fileBarShown={(fileBar?.column ?? null) !== null}
						key={node.splitId}
						place={place}
						renderNode={renderNode}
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
 * what it shows stays mounted.
 */
function FileBarSplit({
	fileBar,
	place,
	renderNode,
	split,
	wrapNeighbor,
}: {
	readonly fileBar: WorkbenchDockedFileBar | null;
	readonly place: WorkbenchDockedAreaPlace;
	readonly renderNode: RenderNode;
	readonly split: WorkbenchDockedSplit;
	readonly wrapNeighbor: ((content: React.ReactNode) => React.ReactNode) | undefined;
}): React.ReactNode {
	const column = fileBar?.column ?? null;
	const fileBarFirst = split.first.kind === 'file-bar';
	const [firstPlace, secondPlace] = splitPlaces(place, 'horizontal');
	const fileBarPlace = fileBarFirst ? firstPlace : secondPlace;
	// Without the File Bar beside it, the neighbor reaches the edge the File Bar would take.
	let neighborPlace = place;
	if (column !== null) neighborPlace = fileBarFirst ? secondPlace : firstPlace;
	const neighbor = renderNode(fileBarFirst ? split.second : split.first, neighborPlace);
	const fileBarPanel =
		column === null ? null : (
			<ResizablePanel
				defaultSize={column.defaultSize}
				groupResizeBehavior='preserve-pixel-size'
				id={column.id}
				maxSize={column.maxSize}
				minSize={column.minSize}
				onResize={column.onResize}
				panelRef={column.panelReference}
			>
				{column.renderContent(fileBarPlace)}
			</ResizablePanel>
		);
	return (
		<ResizablePanelGroup
			disableCursor
			elementRef={fileBar?.areaReference}
			onLayoutChanged={fileBar?.onLayoutChanged ?? ignoreLayout}
			orientation='horizontal'
			resizeTargetMinimumSize={WORKBENCH_RESIZE_TARGET_SIZE_PX}
		>
			{column === null || !fileBarFirst ? null : (
				<>
					{fileBarPanel}
					{column.handle}
				</>
			)}
			<ResizablePanel id='terminal-area' minSize={column?.terminalAreaMinSize}>
				{wrapNeighbor === undefined ? neighbor : wrapNeighbor(neighbor)}
			</ResizablePanel>
			{column === null || fileBarFirst ? null : (
				<>
					{column.handle}
					{fileBarPanel}
				</>
			)}
		</ResizablePanelGroup>
	);
}

/**
 * Two parts by their shares. The File Bar above or below an Area takes its share too, and while this
 * window does not dock it its neighbor takes the whole space.
 */
function AreaSplit({
	fileBarShown,
	place,
	renderNode,
	split,
}: {
	readonly fileBarShown: boolean;
	readonly place: WorkbenchDockedAreaPlace;
	readonly renderNode: RenderNode;
	readonly split: WorkbenchDockedSplit;
}): React.ReactNode {
	const groupReference = React.useRef<ResizablePanelGroupHandle | null>(null);
	const firstId = `${split.splitId}:first`;
	const secondId = `${split.splitId}:second`;
	const [firstPlace, secondPlace] = splitPlaces(place, split.orientation);
	let hidden: 'first' | 'second' | null = null;
	if (!fileBarShown && split.first.kind === 'file-bar') hidden = 'first';
	else if (!fileBarShown && split.second.kind === 'file-bar') hidden = 'second';
	let firstShare = split.ratio * 100;
	if (hidden !== null) firstShare = hidden === 'first' ? 0 : 100;
	React.useLayoutEffect(() => {
		groupReference.current?.setLayout({ [firstId]: firstShare, [secondId]: 100 - firstShare });
	}, [firstId, firstShare, secondId]);
	return (
		<ResizablePanelGroup
			defaultLayout={{ [firstId]: firstShare, [secondId]: 100 - firstShare }}
			disableCursor
			disabled
			groupRef={groupReference}
			id={split.splitId}
			orientation={split.orientation}
			resizeTargetMinimumSize={WORKBENCH_RESIZE_TARGET_SIZE_PX}
		>
			<ResizablePanel hidden={hidden === 'first'} id={firstId}>
				{renderNode(split.first, hidden === 'second' ? place : firstPlace)}
			</ResizablePanel>
			<ResizableHandle className={styles['divider']} disabled hidden={hidden !== null} />
			<ResizablePanel hidden={hidden === 'second'} id={secondId}>
				{renderNode(split.second, hidden === 'first' ? place : secondPlace)}
			</ResizablePanel>
		</ResizablePanelGroup>
	);
}
