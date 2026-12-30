import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { FileOverlayWindowSlots } from '../../../file-overlay';
import {
	FloatingFrame,
	FloatingFrameTitleActions,
	type FloatingFrameClose,
	type FloatingFrameFocusRequest,
} from '../../../floating-frame';
import { useTabRowShare } from '../../hooks/useTabRowShare';
import type { WorkbenchFloatingDockCommand } from '../../hooks/useWorkbenchAreaLayout';
import type { WorkbenchMoves } from '../../hooks/useWorkbenchMoves';
import type {
	WorkbenchFloatingWindowFront,
	WorkbenchFloatingWindows,
} from '../../model/WorkbenchFloatingWindows';
import type { WorkbenchFloatDrop } from '../../model/WorkbenchFloatDrop';
import type { WorkbenchTerminalContext } from '../../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchFloatingFrame,
	WorkbenchFloatingFrameLayout,
} from '../../types/workbench-floating-frame';
import type { WorkbenchFocusRouting } from '../../types/workbench-focus-routing';
import type { WorkbenchTerminalLastLines } from '../../types/workbench-terminal-last-lines';
import type { WorkbenchAgentStatusView } from '../../utils/formatWorkbenchAgentStatus';
import { WorkbenchFloatDropPlace } from '../workbench-float-drop-place/WorkbenchFloatDropPlace';
import { WorkbenchFloatDropZone } from '../workbench-float-drop-zone/WorkbenchFloatDropZone';
import { FloatingWindowAreaTitle } from './components/floating-window-area-title/FloatingWindowAreaTitle';
import { useFloatingAreaSummary } from './hooks/useFloatingAreaSummary';
import { useFloatingWindowLastLine } from './hooks/useFloatingWindowLastLine';
import { useFloatingWindowPicture } from './hooks/useFloatingWindowPicture';
import { useFloatingWindowPipPosition } from './hooks/useFloatingWindowPipPosition';
import styles from './WorkbenchFloatingWindow.module.css';

/** The keys that act on the window while what it shows takes the file shortcuts. */
interface WorkbenchFloatingWindowShortcuts {
	readonly close: string | undefined;
	readonly toggleFull: string | undefined;
}

interface WorkbenchFloatingWindowProps {
	/** The state of the Agent in each terminal, by its Presentation. */
	readonly agentStatuses: ReadonlyMap<string, WorkbenchAgentStatusView>;
	/** Closes the window with everything it holds. */
	readonly close: () => void;
	/** The window's Area of Tabs; null while it holds only this Client's own views. */
	readonly context: WorkbenchTerminalContext | null;
	/** Moves the window's Area into the layout; null where the authority moves none. */
	readonly dock: WorkbenchFloatingDockCommand | null;
	/** Gives the keys to what the window's Area shows. */
	readonly focusArea: () => void;
	/** Gives the keys to the own view the window shows. */
	readonly focusOwnViews: () => void;
	/**
	 * Where a drag of a Panel, a whole Tab or a whole Area drops into the window: over picture in
	 * picture, which then lights up, or, while the window is closed, at the place it offers there.
	 */
	readonly floatDrop: WorkbenchFloatDrop;
	readonly frame: WorkbenchFloatingFrame;
	/**
	 * Whether the keys are in the File Bar, whose current view's toggle is then the one raised place:
	 * the row's active Tab lies flat meanwhile, as while the keys are in the layout beside the window.
	 */
	readonly keysInFileBar: boolean;
	/** Where the text of a terminal picture-in-picture shows ends, where this window reads that. */
	readonly lastLines: WorkbenchTerminalLastLines | undefined;
	readonly layout: WorkbenchFloatingFrameLayout;
	/** Moves a Tab of the window out into a docked row; absent where the authority moves none. */
	readonly moveTabOut: WorkbenchMoves['tabOutOfWindow'] | undefined;
	/** Draws what this Client's own views show into the window's places, and file Panels' contents. */
	readonly renderOwnViews: (place: {
		readonly front: WorkbenchFloatingWindowFront;
		readonly slots: FileOverlayWindowSlots;
	}) => React.ReactNode;
	/** Draws the Panels of the shown Tab of the window's Area. */
	readonly renderPanels: (context: WorkbenchTerminalContext) => React.ReactNode;
	/**
	 * Draws the window's one row of Tabs, those of its Area and of this Client's own views, whose
	 * blank space answers a double click with `onBlankDoubleClick`.
	 */
	readonly renderTabs: (
		context: WorkbenchTerminalContext | null,
		onBlankDoubleClick: () => void,
	) => React.ReactNode;
	/** Gives the keys back to the docked layout. */
	readonly returnToTerminal: () => void;
	readonly shortcuts: WorkbenchFloatingWindowShortcuts;
	readonly supplyFocusRegion: WorkbenchFocusRouting['supplyRegion'];
	readonly tabIdentityIcons: ReadonlyMap<string, React.ReactNode> | undefined;
	/** The Tabs whose file the next one opened for a look replaces. */
	readonly previewTabs: ReadonlySet<string> | undefined;
	/** The file contents with unsaved text, this window's or another's. */
	readonly unsavedContents: ReadonlySet<string> | undefined;
	readonly windows: WorkbenchFloatingWindows;
	readonly workspaceId: string;
}

/** What stands in the window's row and answers a double click itself: the strip and every control. */
const ROW_PART = '[data-horizontal-track], button, a, input, [role="tab"], [role="button"]';

const NO_SHORTCUTS: WorkbenchFloatingWindowShortcuts = {
	close: undefined,
	toggleFull: undefined,
};

/** The asks for the keys that only picture-in-picture takes, and how to make one. */
function usePictureFocusAsks(pip: boolean): {
	readonly ask: () => void;
	readonly request: FloatingFrameFocusRequest;
} {
	const [count, setCount] = React.useState(0);
	const taken = React.useRef(0);
	// Each ask has its own `take`: the picture calls it in a layout effect, which runs before those of
	// this component, where a memoized function would still know only the ask before.
	const request = React.useMemo(
		(): FloatingFrameFocusRequest => ({
			count,
			take: () => {
				if (taken.current === count) return false;
				taken.current = count;
				return true;
			},
		}),
		[count],
	);
	// One that comes as the window grows lapses, so that it cannot move the keys once it shrinks.
	React.useLayoutEffect(() => {
		if (!pip) request.take();
	}, [pip, request]);
	const ask = useMemoizedFn(() => {
		setCount((asks) => asks + 1);
	});
	return { ask, request };
}

/**
 * A Workspace's floating window: the one pop-up over its layout, as the released file overlay. One
 * row holds the Tabs of its Area and of the views this Client alone has, then the title actions; below
 * it is what the Tab in front shows, and the others stay mounted behind it.
 * Shrunk to picture-in-picture, a Tab of a single file lays out anew at that size, as the file
 * overlay's content does; anything else keeps the size it has in the large window and shows as a
 * picture of its focused Panel, so that no terminal changes its columns: the part where a terminal's
 * text ends or an Agent's conversation does, at a size to read, or a page's top across its width.
 */
export function WorkbenchFloatingWindow({
	agentStatuses,
	close,
	context,
	dock,
	focusArea,
	focusOwnViews,
	floatDrop,
	frame,
	keysInFileBar,
	lastLines,
	layout,
	moveTabOut,
	previewTabs,
	renderOwnViews,
	renderPanels,
	renderTabs,
	returnToTerminal,
	shortcuts,
	supplyFocusRegion,
	tabIdentityIcons,
	unsavedContents,
	windows,
	workspaceId,
}: WorkbenchFloatingWindowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const readWindow = () => windows.of(workspaceId);
	const window = React.useSyncExternalStore(windows.subscribe, readWindow, readWindow);
	const { front, mode } = window;
	const ownViewCount = window.ownViews.tabs.length;
	const { kind } = mode;
	const pip = kind === 'pip';
	const floatDropState = React.useSyncExternalStore(
		floatDrop.subscribe,
		floatDrop.getSnapshot,
		floatDrop.getSnapshot,
	);
	const takesDrag = pip && floatDropState.shown;
	const offersPlace = kind === 'closed' && floatDropState.shown;
	const { ghost, lit } = floatDropState;
	const dropPlace = React.useMemo(
		() =>
			offersPlace
				? { content: <WorkbenchFloatDropPlace float={floatDrop} ghost={lit ? ghost : null} />, lit }
				: null,
		[floatDrop, ghost, lit, offersPlace],
	);
	const summary = useFloatingAreaSummary(context);
	const areaInFront = context !== null && front === 'area';
	// Everything its row holds, whichever of it shows.
	const count = (summary?.count ?? 0) + ownViewCount;
	const pipPosition = useFloatingWindowPipPosition(layout, pip || offersPlace, workspaceId);
	const bodyReference = React.useRef<HTMLDivElement | null>(null);
	const [body, setBody] = React.useState<HTMLDivElement | null>(null);
	const attachBody = useMemoizedFn((element: HTMLDivElement | null) => {
		bodyReference.current = element;
		setBody(element);
	});
	const [stage, setStage] = React.useState<HTMLDivElement | null>(null);
	const presentationId = summary?.presentationId ?? null;
	const lastLine = useFloatingWindowLastLine(
		pip && areaInFront ? lastLines : undefined,
		presentationId,
	);
	// Shrunk, the window shows a picture of its content, which keeps its size: nothing lays out anew
	// on the way there or back, however long the text is.
	const shownPanelId = summary?.panelId ?? null;
	const shownPanel = React.useMemo(
		() => (shownPanelId === null ? null : { panelId: shownPanelId }),
		[shownPanelId],
	);
	useFloatingWindowPicture({ active: pip, body, lastLine, shows: shownPanel, stage });
	const [titleActions, setTitleActions] = React.useState<HTMLDivElement | null>(null);
	const [row, setRow] = React.useState<HTMLDivElement | null>(null);
	const share = useTabRowShare(row, count, String(dock !== null && areaInFront));
	const titleActionsMost = share.titleActions;
	const [ownContent, setOwnContent] = React.useState<HTMLDivElement | null>(null);
	// What the own views show, between their breadcrumbs and their info row, which stay where they are.
	const [ownView, setOwnView] = React.useState<HTMLElement | null>(null);
	const shownOwnView = React.useMemo(
		() => (ownView === null ? null : { view: ownView }),
		[ownView],
	);
	useFloatingWindowPicture({
		active: pip && !areaInFront,
		body,
		lastLine: null,
		shows: shownOwnView,
		stage: ownContent,
	});
	const [ownPipTitle, setOwnPipTitle] = React.useState<HTMLDivElement | null>(null);
	const slots = React.useMemo(
		(): FileOverlayWindowSlots => ({
			attachView: setOwnView,
			content: ownContent,
			count,
			pipTitle: ownPipTitle,
			titleActions,
			titleActionsMost,
		}),
		[count, ownContent, ownPipTitle, titleActions, titleActionsMost],
	);
	const focusContent = useMemoizedFn(() => {
		if (areaInFront) focusArea();
		else focusOwnViews();
	});
	const { ask, request } = usePictureFocusAsks(pip);
	const focusRegion = useMemoizedFn(() => {
		if (pip) ask();
		else focusContent();
	});
	// Picture-in-picture lies hidden beneath a File Bar over the terminal area, so the region cycle
	// goes past it there.
	const reached = pip ? !layout.underFileBar : kind !== 'closed';
	React.useEffect(
		() => (reached ? supplyFocusRegion('file-overlay', focusRegion) : undefined),
		[focusRegion, reached, supplyFocusRegion],
	);
	// Only what the window's keys act on says them: the file shortcuts are out of a terminal's reach.
	const { close: closeShortcut, toggleFull } =
		areaInFront && summary?.kind !== 'file' ? NO_SHORTCUTS : shortcuts;
	const closeLabel =
		count > 1
			? intl.formatMessage(workbenchMessages.floatingWindowCloseCount, { count })
			: intl.formatMessage(workbenchMessages.floatingWindowClose);
	const frameClose = React.useMemo(
		(): FloatingFrameClose => ({ label: closeLabel, run: close, shortcut: closeShortcut }),
		[close, closeLabel, closeShortcut],
	);
	// The row is the window's title bar: a double click on its blank space makes the window as large
	// as it goes, and another gives its size back, as a desktop window's title bar does. The strip
	// hands over its own blank space itself; Tabs and buttons keep their double click.
	const toggleFullSize = useMemoizedFn(() => frame.dispatch({ type: 'full-toggled' }));
	const shrink = useMemoizedFn(() => frame.dispatch({ type: 'dismissed' }));
	const toggleFullFromBlank = useMemoizedFn((event: React.MouseEvent<HTMLElement>) => {
		const { target } = event;
		if (event.button !== 0 || !(target instanceof Element)) return;
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		if (target.closest(ROW_PART) === null) toggleFullSize();
	});
	// A layout that takes the window's Tabs into its own row has the Tab in front there with them.
	const shownTabId = summary?.tabId ?? null;
	const tabOut =
		!areaInFront || shownTabId === null || dock?.asOwnArea !== true
			? undefined
			: (moveTabOut?.(context.terminalContextId, shownTabId) ?? undefined);
	return (
		<>
			<FloatingFrame
				close={frameClose}
				contentLaysOutSmall={false}
				contentReference={areaInFront && summary?.kind !== 'file' ? null : bodyReference}
				dispatch={frame.dispatch}
				dropLit={takesDrag && lit}
				dropPlace={dropPlace}
				focusContent={focusContent}
				focusRequest={request}
				focusTerminal={returnToTerminal}
				frameId={workspaceId}
				label={intl.formatMessage(workbenchMessages.floatingWindowLabel)}
				mode={mode}
				movePip={layout.movePip}
				inactive={layout.inactive}
				keepOpen={layout.keepOpen}
				openBox={layout.openBox}
				pipGlideFrom={layout.pipGlideFrom}
				pipPosition={pipPosition}
				pipSize={layout.pipSize}
				pipTitle={
					areaInFront && summary !== null ? (
						<FloatingWindowAreaTitle
							agentStatus={presentationId === null ? undefined : agentStatuses.get(presentationId)}
							context={context}
							count={count}
							previewTabs={previewTabs}
							summary={summary}
							tabIdentityIcons={tabIdentityIcons}
							unsavedContents={unsavedContents}
						/>
					) : (
						<div className={styles['ownPipTitle']} ref={setOwnPipTitle} />
					)
				}
				regions={layout.regions}
				resizePip={layout.resizePip}
				restoreLabel={
					areaInFront && summary !== null
						? intl.formatMessage(workbenchMessages.floatingWindowRestorePip, {
								name: summary.name,
							})
						: intl.formatMessage(workbenchMessages.floatingWindowRestore)
				}
				returnFocus={returnToTerminal}
				takesDrag={takesDrag}
				underFileBar={layout.underFileBar}
			>
				<div
					className={styles['row']}
					data-floating-frame-handle=''
					data-keys-elsewhere={layout.inactive || keysInFileBar || undefined}
					data-pip={pip || undefined}
					data-slot='workbench-floating-window-row'
					inert={pip}
					onDoubleClick={toggleFullFromBlank}
					ref={setRow}
					style={
						{
							'--ob-comp-tab-strip-row-start-inset': 'var(--ob-comp-floating-frame-tab-inset)',
						} satisfies React.CSSProperties
					}
				>
					<div
						className={styles['tabs']}
						data-slot='workbench-floating-area'
						data-terminal-context-id={context?.terminalContextId}
					>
						{context === null && ownViewCount === 0 ? null : renderTabs(context, toggleFullSize)}
					</div>
					<FloatingFrameTitleActions
						close={frameClose}
						contentActions={setTitleActions}
						onShrink={shrink}
						dock={
							areaInFront && dock !== null
								? { label: dock.label, run: () => dock.run('button') }
								: undefined
						}
						dockTab={tabOut}
						full={mode.tier === 'full'}
						onToggleFull={toggleFullSize}
						toggleFullShortcut={toggleFull}
					/>
				</div>
				<div
					className={styles['body']}
					data-pip={pip || undefined}
					data-surface={areaInFront && summary?.kind === 'terminal' ? 'terminal' : undefined}
					ref={attachBody}
					// A Panel's title stands under its Tab's, which this row starts further in.
					style={
						{
							'--ob-comp-workbench-panel-title-inset':
								'calc(var(--ob-comp-floating-frame-tab-inset) + var(--ob-comp-workbench-tab-icon-inset))',
						} satisfies React.CSSProperties
					}
				>
					{context === null ? null : (
						<div
							key={context.terminalContextId}
							className={styles['areaContent']}
							data-behind={!areaInFront || undefined}
							data-picture={pip || undefined}
							data-slot='workbench-floating-area'
							data-terminal-context-id={context.terminalContextId}
							data-workbench-focus-region='terminal'
							inert={pip || !areaInFront}
							ref={setStage}
						>
							{renderPanels(context)}
						</div>
					)}
					<div
						className={styles['ownContent']}
						data-picture={pip || undefined}
						hidden={areaInFront}
						inert={pip}
						ref={setOwnContent}
					/>
				</div>
				{takesDrag ? <WorkbenchFloatDropZone float={floatDrop} /> : null}
			</FloatingFrame>
			{renderOwnViews({ front, slots })}
		</>
	);
}
