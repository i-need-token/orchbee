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
import type { WorkbenchRowContentPlace } from '../../types/workbench-panel-file';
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
	/** Gives the keys to the tab of the own view the window shows. */
	readonly focusOwnViews: () => void;
	/**
	 * Where a drag of a Panel, a whole Tab or a whole Area drops into the window: over picture in
	 * picture, which then lights up, or, while the window is closed, at the place it offers there.
	 */
	readonly floatDrop: WorkbenchFloatDrop;
	readonly frame: WorkbenchFloatingFrame;
	/** Where the text of a terminal picture-in-picture shows ends, where this window reads that. */
	readonly lastLines: WorkbenchTerminalLastLines | undefined;
	readonly layout: WorkbenchFloatingFrameLayout;
	/** Starts a new file, as a double click on the row's blank space does in VS Code. */
	readonly newFile: (() => void) | undefined;
	/** Draws this Client's own views into the window's places, and the contents of file Panels. */
	readonly renderOwnViews: (place: {
		readonly front: WorkbenchFloatingWindowFront;
		readonly slots: FileOverlayWindowSlots;
	}) => React.ReactNode;
	/**
	 * Draws the Panels of the shown Tab of the window's Area: `rowActions` is the place in the window's
	 * row for the title actions of a file alone in that Tab, null while the row shows none of them.
	 */
	readonly renderPanels: (
		context: WorkbenchTerminalContext,
		rowActions: WorkbenchRowContentPlace | null,
	) => React.ReactNode;
	/**
	 * Draws the New Tab button of the window's Area after the own views' tabs while they follow its
	 * Tabs, whose row then draws none of its own.
	 */
	readonly renderNewTab: (context: WorkbenchTerminalContext) => React.ReactNode;
	/**
	 * Draws the Tab row of the window's Area: `followed` while the own views' tabs stand after it, and
	 * `behind` while the window shows one of those.
	 */
	readonly renderTabs: (
		context: WorkbenchTerminalContext,
		place: { readonly behind: boolean; readonly followed: boolean },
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

/** The parts of the Area's Tab row that are not its blank space. */
const NOT_BLANK = '[role="tab"], button, input, [data-tab-id], [data-group-id]';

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
 * row holds the Tabs of its Area, then those of the views this Client alone has, then the title
 * actions; below it is what the Tab or view in front shows, and the others stay mounted behind it.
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
	lastLines,
	layout,
	newFile,
	previewTabs,
	renderOwnViews,
	renderPanels,
	renderNewTab,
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
	const ownViewCount = window.ownViews.ids.length;
	const ownViews = ownViewCount > 0;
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
	const fileAlone = summary?.fileAlone === true;
	const picture = pip && !fileAlone;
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
		picture && areaInFront ? lastLines : undefined,
		presentationId,
	);
	useFloatingWindowPicture({
		active: picture,
		body,
		lastLine,
		panelId: summary?.panelId ?? null,
		stage,
	});
	const [ownTabs, setOwnTabs] = React.useState<HTMLDivElement | null>(null);
	const [titleActions, setTitleActions] = React.useState<HTMLDivElement | null>(null);
	const [row, setRow] = React.useState<HTMLDivElement | null>(null);
	const share = useTabRowShare(row, count, String(dock !== null && areaInFront));
	const titleActionsMost = share.titleActions;
	const rowActions = React.useMemo(
		() => (titleActions === null ? null : { element: titleActions, most: titleActionsMost }),
		[titleActions, titleActionsMost],
	);
	const [ownContent, setOwnContent] = React.useState<HTMLDivElement | null>(null);
	const [ownPipTitle, setOwnPipTitle] = React.useState<HTMLDivElement | null>(null);
	const slots = React.useMemo(
		(): FileOverlayWindowSlots => ({
			content: ownContent,
			count,
			pipTitle: ownPipTitle,
			row: ownTabs,
			titleActions,
			titleActionsMost,
		}),
		[count, ownContent, ownPipTitle, ownTabs, titleActions, titleActionsMost],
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
	// The active Tab selects nothing as it is pressed, so behind the own views its press shows the Area.
	// The Area takes the keys as the press ends: until then the press would give them to the Tab.
	const areaPressed = React.useRef(false);
	const showArea = (event: React.PointerEvent): void => {
		areaPressed.current = false;
		if (areaInFront || event.button !== 0 || !(event.target instanceof Element)) return;
		if (event.target.closest('[data-tab-id]') === null) return;
		if (event.target.closest('button') !== null) return;
		windows.show(workspaceId, 'area');
		areaPressed.current = true;
	};
	const focusPressedArea = (): void => {
		if (!areaPressed.current) return;
		areaPressed.current = false;
		focusArea();
	};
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
	return (
		<>
			<FloatingFrame
				close={frameClose}
				contentReference={areaInFront && !fileAlone ? null : bodyReference}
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
				openInsets={layout.openInsets}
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
				resizeOpen={layout.resizeOpen}
				resizePip={layout.resizePip}
				restoreLabel={
					areaInFront && summary !== null
						? intl.formatMessage(workbenchMessages.floatingWindowRestorePip, {
								name: summary.name,
							})
						: intl.formatMessage(workbenchMessages.floatingWindowRestore)
				}
				returnFocus={returnToTerminal}
				scrimDrop={layout.scrimDrop}
				takesDrag={takesDrag}
				underFileBar={layout.underFileBar}
			>
				<div
					className={styles['row']}
					data-pip={pip || undefined}
					data-slot='workbench-floating-window-row'
					inert={pip}
					ref={setRow}
				>
					<div className={styles['tabs']}>
						{context === null ? null : (
							<div
								key={context.terminalContextId}
								className={styles['areaTabs']}
								data-followed={ownViews || undefined}
								data-slot='workbench-floating-area'
								data-terminal-context-id={context.terminalContextId}
								onClick={focusPressedArea}
								onDoubleClick={({ button, target }) => {
									if (button !== 0 || !(target instanceof Element)) return;
									if (target.closest(NOT_BLANK) === null) newFile?.();
								}}
								onPointerDown={showArea}
							>
								{renderTabs(context, { behind: !areaInFront, followed: ownViews })}
							</div>
						)}
						<div
							className={styles['ownTabs']}
							data-present={ownViews || undefined}
							ref={setOwnTabs}
						/>
						{context === null || !ownViews ? null : renderNewTab(context)}
					</div>
					<FloatingFrameTitleActions
						close={frameClose}
						contentActions={setTitleActions}
						dock={
							areaInFront && dock !== null
								? { label: dock.label, run: () => dock.run('button') }
								: undefined
						}
						full={mode.tier === 'full'}
						onToggleFull={() => {
							frame.dispatch({ type: 'full-toggled' });
						}}
						toggleFullShortcut={toggleFull}
					/>
				</div>
				<div
					className={styles['body']}
					data-pip={pip || undefined}
					data-surface={areaInFront && summary?.kind === 'terminal' ? 'terminal' : undefined}
					ref={attachBody}
				>
					{context === null ? null : (
						<div
							key={context.terminalContextId}
							className={styles['areaContent']}
							data-behind={!areaInFront || undefined}
							data-laid-out={fileAlone || undefined}
							data-picture={picture || undefined}
							data-slot='workbench-floating-area'
							data-terminal-context-id={context.terminalContextId}
							data-workbench-focus-region='terminal'
							inert={pip || !areaInFront}
							ref={setStage}
						>
							{renderPanels(context, areaInFront ? rowActions : null)}
						</div>
					)}
					<div
						className={styles['ownContent']}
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
