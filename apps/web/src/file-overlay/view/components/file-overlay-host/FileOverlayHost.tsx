import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	useLayoutEffect,
	useMemo,
	useState,
	useSyncExternalStore,
	type CSSProperties,
	type PointerEvent,
	type ReactNode,
} from 'react';

import { runningPointerDrags, type PointerDropTarget } from '../../../../pointer-drag';
import {
	fileOverlayCover,
	fileOverlayPipBox,
	type FileOverlayPipPosition,
	type FileOverlayPipSize,
} from '../../../model';
import { projectFileOverlayRow } from '../../../workspace-stores';
import type { FileOverlayHostProps, FileOverlayRegionElements } from '../../file-overlay-contract';
import { FileOverlayCloseDialog } from './components/file-overlay-close-dialog/FileOverlayCloseDialog';
import { FileOverlayEdge } from './components/file-overlay-edge/FileOverlayEdge';
import { FileOverlayFrame } from './components/file-overlay-frame/FileOverlayFrame';
import { FileOverlayPanelViews } from './components/file-overlay-panel-views/FileOverlayPanelViews';
import {
	createFileOverlayTextEditorSlot,
	FileOverlayHostRow,
	FileOverlayHostStoreProvider,
	FileOverlayHostView,
	useFileOverlayHostDispatch,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostStore,
	useFileOverlayRowActs,
	useFileOverlayRowShownTab,
} from './contexts/file-overlay-host-store';
import { useFileOverlayDrop } from './hooks/useFileOverlayDrop';
import { useFileOverlayFocusRequest } from './hooks/useFileOverlayFocusRequest';
import { useFileOverlayRegions } from './hooks/useFileOverlayRegions';
import styles from './FileOverlayHost.module.css';

/**
 * The shown Workspace's overlay: nothing while it is closed, the scrim and frame while it is open,
 * and the frame alone at picture-in-picture's box while it is shrunk; over all of them, the save
 * question while a close waits on it. Where Panels show the Workspace's files, it also draws each
 * such Panel's view, whether or not the overlay itself shows.
 */
export function FileOverlayHost({
	breadcrumbs,
	changeDiffView,
	changes,
	commands,
	contents,
	diffView,
	dispatch,
	editor,
	fileBarPosition,
	focusTerminal,
	frameDrop,
	gitDecorations,
	movePip,
	onPipPlace,
	panelViews,
	pipPosition,
	pipSize,
	platform,
	ref,
	regions,
	renderBlame,
	replacePreviews,
	resizePip,
	returnFocus,
	scrimDrop,
	shortcutLabels,
	sidebarDocked,
	store,
	underFileBar,
	workspaceId,
}: FileOverlayHostProps): ReactNode {
	const [textEditor] = useState(createFileOverlayTextEditorSlot);
	const rowStore = useMemo(() => projectFileOverlayRow(store), [store]);
	const rowTabId = useFileOverlayRowShownTab(rowStore);
	const rowActs = useFileOverlayRowActs(store);
	const layer = (
		<FileOverlayLayer
			fileBarPosition={fileBarPosition}
			frameDrop={frameDrop}
			movePip={movePip}
			onPipPlace={onPipPlace}
			pipPosition={pipPosition}
			pipSize={pipSize}
			regions={regions}
			resizePip={resizePip}
			scrimDrop={scrimDrop}
			sidebarDocked={sidebarDocked}
			underFileBar={underFileBar}
		/>
	);
	const requests = useFileOverlayFocusRequest(
		ref,
		textEditor.searchSeed,
		textEditor.heldSearchSeed,
	);
	return (
		<FileOverlayHostStoreProvider
			breadcrumbs={breadcrumbs}
			breadcrumbsRequest={requests.breadcrumbs}
			changeDiffView={changeDiffView}
			changes={changes}
			commands={commands}
			contents={contents}
			diffView={diffView}
			dispatch={dispatch}
			editor={editor}
			focusRequest={requests.focus}
			focusTerminal={focusTerminal}
			gitDecorations={gitDecorations}
			platform={platform}
			renderBlame={renderBlame}
			replacePreviews={replacePreviews}
			returnFocus={returnFocus}
			shortcutLabels={shortcutLabels}
			store={store}
			textEditor={textEditor}
			workspaceId={workspaceId}
		>
			{panelViews === undefined ? (
				layer
			) : (
				<>
					{/* The views this window alone holds still show in the overlay, as before Panels. While a
					    Panel's tab is the active one, the asks for the keys wait for that Panel's view. */}
					<FileOverlayHostRow store={rowStore}>
						<FileOverlayHostView active={rowActs} row>
							{layer}
						</FileOverlayHostView>
					</FileOverlayHostRow>
					<FileOverlayPanelViews rowTabId={rowTabId} views={panelViews} />
				</>
			)}
			<FileOverlayCloseDialog />
		</FileOverlayHostStoreProvider>
	);
}

interface FileOverlayLayerProps {
	readonly fileBarPosition: FileOverlayHostProps['fileBarPosition'];
	readonly frameDrop: FileOverlayHostProps['frameDrop'];
	readonly movePip: (position: FileOverlayPipPosition) => void;
	readonly onPipPlace: FileOverlayHostProps['onPipPlace'];
	readonly pipPosition: FileOverlayPipPosition | null;
	readonly pipSize: FileOverlayPipSize | null;
	readonly regions: FileOverlayRegionElements;
	readonly resizePip: (position: FileOverlayPipPosition, size: FileOverlayPipSize) => void;
	readonly scrimDrop: PointerDropTarget | null;
	readonly sidebarDocked: boolean;
	readonly underFileBar: boolean;
}

/**
 * The overlay over the Workbench, outside its layout, so the terminal area keeps its size. While it
 * is open, the scrim dims the tier's cover below the 36px row and the frame sits inside it; the rest
 * of the window stays operable. Files dragged over the scrim drop on the terminal it covers, and over
 * the frame they open. While the window offers left-expand, the frame's left edge chooses between it
 * and default. Shrunk, the same frame shows at picture-in-picture's box with everything around it
 * operable, so its content stays mounted, and the scrim fades out of the way. While a drag inside
 * the window runs, picture-in-picture fades and lets it through to the places beneath, as the
 * Workbench's own cards do; files dragged in from outside, which nothing beneath takes, still drop
 * on it. A File Bar shown over the terminal area covers it, and picture-in-picture shows again
 * where it was once that File Bar closes.
 */
function FileOverlayLayer({
	fileBarPosition,
	frameDrop,
	movePip,
	onPipPlace,
	pipPosition,
	pipSize,
	regions,
	resizePip,
	scrimDrop,
	sidebarDocked,
	underFileBar,
}: FileOverlayLayerProps): ReactNode {
	const kind = useFileOverlayHostStore((state) => state.mode.kind);
	const tier = useFileOverlayHostStore((state) => state.mode.tier);
	const leftExpandOffered = useFileOverlayHostStore((state) => state.mode.leftExpandOffered);
	const dispatch = useFileOverlayHostDispatch();
	const focusRequest = useFileOverlayHostFocusRequest();
	const shown = kind !== 'closed';
	const measured = useFileOverlayRegions(regions, sidebarDocked, fileBarPosition, shown);
	// An ask the overlay does not show for lapses, so that it cannot move the keys when it shows
	// later. While the overlay shows, the frame's row or picture-in-picture takes the ask.
	useLayoutEffect(() => {
		if (focusRequest.count > 0 && !shown) focusRequest.take();
	}, [focusRequest, shown]);
	// Where picture-in-picture shows, out of sight under the File Bar shown over the terminal area.
	const pipShows = kind === 'pip' && !underFileBar && measured !== null;
	useLayoutEffect(() => {
		if (onPipPlace === undefined) return;
		onPipPlace(
			pipShows && measured !== null
				? {
						box: fileOverlayPipBox(measured, pipPosition, pipSize),
						corner: pipPosition?.corner ?? 'bottom-right',
					}
				: null,
		);
	}, [measured, onPipPlace, pipPosition, pipShows, pipSize]);
	useLayoutEffect(() => () => onPipPlace?.(null), [onPipPlace]);
	const [scrim, setScrim] = useState<HTMLDivElement | null>(null);
	const dropTarget = useFileOverlayDrop(scrimDrop, kind === 'open' ? scrim : null);
	// Only picture-in-picture lets a running drag through; the open overlay ignores drags.
	const drags = runningPointerDrags(document);
	const pipDragThrough = (): boolean => kind === 'pip' && drags.runs();
	const dragThrough = useSyncExternalStore(drags.subscribe, pipDragThrough, pipDragThrough);
	// A press on the scrim shrinks the overlay to picture-in-picture and gives the terminal the keys.
	// The scrim is gone before the press's mousedown, which would land on the Workbench root and blur
	// the terminal again, so the press is cancelled.
	const dismiss = useMemoizedFn((event: PointerEvent<HTMLDivElement>) => {
		if (event.button !== 0) return;
		event.preventDefault();
		dispatch({ type: 'dismissed' });
	});
	if (!shown || measured === null) return null;
	const cover = fileOverlayCover(measured, tier);
	const pipBox = fileOverlayPipBox(measured, pipPosition, pipSize);
	const pip =
		kind === 'pip' ? { box: pipBox, move: movePip, regions: measured, resize: resizePip } : null;
	// Which side of the overlay picture-in-picture is on, which motion between them follows.
	const side = (start: number, size: number, coverStart: number, coverSize: number): number =>
		Math.sign(start + size / 2 - (coverStart + coverSize / 2));
	const edgeTier =
		pip !== null || tier === 'full' || !leftExpandOffered || measured.sidebar === null
			? null
			: tier;
	// Each child keeps its place whichever mode shows, so the frame and its content stay mounted.
	return (
		<div
			className={styles['layer']}
			data-drag-through={dragThrough || undefined}
			data-mode={kind}
			data-slot='file-overlay'
			data-tier={tier}
			data-under-file-bar={underFileBar || undefined}
			style={
				{
					'--ob-comp-file-overlay-cover-block-size': `${cover.height}px`,
					'--ob-comp-file-overlay-cover-block-start': `${cover.top}px`,
					'--ob-comp-file-overlay-cover-inline-size': `${cover.width}px`,
					'--ob-comp-file-overlay-cover-inline-start': `${cover.left}px`,
					'--ob-comp-file-overlay-pip-block-side': side(
						pipBox.top,
						pipBox.height,
						cover.top,
						cover.height,
					),
					'--ob-comp-file-overlay-pip-block-size': `${pipBox.height}px`,
					'--ob-comp-file-overlay-pip-block-start': `${pipBox.top}px`,
					'--ob-comp-file-overlay-pip-inline-side': side(
						pipBox.left,
						pipBox.width,
						cover.left,
						cover.width,
					),
					'--ob-comp-file-overlay-pip-inline-size': `${pipBox.width}px`,
					'--ob-comp-file-overlay-pip-inline-start': `${pipBox.left}px`,
				} satisfies CSSProperties
			}
		>
			<div
				aria-hidden='true'
				className={styles['scrim']}
				data-drop-target={dropTarget || undefined}
				data-hidden={pip === null ? undefined : ''}
				data-slot='file-overlay-scrim'
				onPointerDown={dismiss}
				ref={setScrim}
			/>
			<FileOverlayFrame drop={frameDrop} pip={pip} />
			{edgeTier === null ? null : <FileOverlayEdge regions={measured} tier={edgeTier} />}
		</div>
	);
}
