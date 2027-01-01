import { ContextMenu, ContextMenuTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import { WorkbenchActionContextMenuContent } from '../../../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { WORKBENCH_ACTION_IDS } from '../../../../../../../../actions/workbench-action-ids';
import type { WorkbenchActionMenuEntry } from '../../../../../../../../types/workbench-action-menu';
import {
	getTerminalDisplayTitle,
	type TerminalPresentation,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../../../types/terminal-tab-presentation-layer';
import type {
	WorkbenchTerminalPresentationReadiness,
	WorkbenchTerminalSurface,
	WorkbenchTerminalSurfaceProps,
} from '../../../../../../../../types/workbench-terminal-surface';
import type { WorkbenchTerminalFocusRequest } from '../../../../../../../../model/resolveWorkbenchFocusTarget';
import { usePanelMenuView } from '../../hooks/usePanelMenuView';
import { buildWorkbenchPanelMenuEntries } from '../../utils/buildWorkbenchPanelMenuEntries';
import { useWorkbenchTerminalContextMenu } from './hooks/useWorkbenchTerminalContextMenu';
import { useWorkbenchTerminalActions } from './hooks/useWorkbenchTerminalActions';
import { useWorkbenchTerminalPathDrop } from './hooks/useWorkbenchTerminalPathDrop';
import { useWorkbenchTerminalSelection } from './hooks/useWorkbenchTerminalSelection';
import styles from './WorkbenchTerminalViewport.module.css';

interface WorkbenchTerminalViewportProps {
	/**
	 * Whether its Panel shows this terminal: the main terminal while the child terminal drawer is
	 * collapsed, else the child the drawer is open on. Only that terminal takes the keyboard by itself.
	 */
	readonly displayed: boolean;
	readonly layer: TerminalTabPresentationLayer;
	readonly layoutSettled: boolean;
	readonly panelId: string;
	readonly terminal: TerminalPresentation;
	readonly terminalAutoFocusAllowed: boolean;
	readonly terminalFocusRequest: WorkbenchTerminalFocusRequest | null;
	readonly terminalRole: 'child' | 'primary';
	readonly terminalSurface?: WorkbenchTerminalSurface | undefined;
	readonly view: WorkbenchPanelWorkspaceView;
	/** Hears how far the terminal is, as it comes. */
	readonly reportReadiness?:
		| ((readiness: WorkbenchTerminalPresentationReadiness) => void)
		| undefined;
}

export function WorkbenchTerminalViewport({
	displayed,
	layer,
	layoutSettled,
	panelId,
	terminal,
	terminalAutoFocusAllowed,
	terminalFocusRequest,
	terminalRole,
	terminalSurface: TerminalSurface,
	view,
	reportReadiness,
}: WorkbenchTerminalViewportProps): React.ReactNode {
	const viewportRef = React.useRef<HTMLDivElement>(null);
	const terminalFileLinks = view.terminalFileLinks;
	const terminalWebLinks = view.terminalWebLinks;
	const [displayReady, setDisplayReady] = React.useState<{
		readonly presentationId: string;
		readonly surface: WorkbenchTerminalSurface;
	} | null>(null);
	const contextMenu = useWorkbenchTerminalContextMenu({
		panelId,
		splitPanel: view.splitPanel,
	});
	const terminalActions = useWorkbenchTerminalActions({
		onFindOpened: contextMenu.transferFocus,
		parentScope: view.actionScope,
		presentationId: terminal.presentationId,
		runtime: view.actionRuntime,
		shortcutLabelForAction: view.shortcutLabelForAction,
	});
	// Only the shown layer's terminal takes drops; an incoming or retained one is on its way.
	const dropTarget = useWorkbenchTerminalPathDrop(
		layer.mode === 'active' ? view.terminalPathDrops : undefined,
		terminal.presentationId,
		terminalActions.scope,
		viewportRef,
	);
	useWorkbenchTerminalSelection(
		layer.mode === 'active' ? view.terminalSelections : undefined,
		viewportRef,
		terminalActions.selectionText,
	);
	const closeTerminal = terminalClose(terminalRole, panelId, terminal, view);
	const menuView = usePanelMenuView(panelId, view);
	const panelEntries = buildWorkbenchPanelMenuEntries({
		agentStartPresentationId: terminal.presentationId,
		close:
			closeTerminal === undefined
				? undefined
				: {
						run: closeTerminal,
						// The menu opens on the terminal the Panel shows, which the Close key closes too.
						shortcut: view.shortcutLabelForAction(WORKBENCH_ACTION_IDS.closeActiveTerminal),
					},
		panelId,
		source: 'context-menu',
		split: contextMenu.split,
		takeControl: terminalActions.takeControl,
		view: menuView.view,
	});
	const entries: readonly WorkbenchActionMenuEntry[] =
		terminalActions.entries.length === 0
			? panelEntries
			: [
					...terminalActions.entries,
					{ id: 'terminal-product-actions', kind: 'separator' },
					...panelEntries,
				];

	return (
		<ContextMenu
			onOpenChange={(open) => {
				if (open) menuView.menuOpens();
				terminalActions.onMenuOpenChange(open);
			}}
			onOpenChangeComplete={terminalActions.onMenuOpenChangeComplete}
		>
			<ContextMenuTrigger
				aria-label={getTerminalDisplayTitle(terminal)}
				className={styles['viewport']}
				data-drop-target={dropTarget || undefined}
				data-panel-id={panelId}
				data-slot='workbench-terminal-viewport'
				data-terminal-presentation-id={terminal.presentationId}
				data-terminal-display-ready={
					displayReady?.presentationId === terminal.presentationId &&
					displayReady.surface === TerminalSurface
						? 'true'
						: undefined
				}
				data-terminal-displayed={displayed || undefined}
				data-terminal-role={terminalRole}
				onContextMenu={(event) => {
					if (terminalActions.captureContext(event)) {
						contextMenu.captureFinalFocus(event.currentTarget);
						return;
					}
					event.preventDefault();
					event.stopPropagation();
				}}
				ref={viewportRef}
				tabIndex={0}
			>
				{TerminalSurface === undefined || (layer.mode === 'incoming' && !layoutSettled) ? null : (
					<TerminalSurface
						actionRuntime={view.actionRuntime}
						actionScope={terminalActions.scope}
						admitBellEffect={view.admitTerminalBellEffect}
						autoFocus={
							displayed &&
							terminalAutoFocusAllowed &&
							layoutSettled &&
							layer.mode === 'active' &&
							view.activeTab?.focusedPanelId === panelId
						}
						focusRequest={
							terminalFocusRequest?.presentationId === terminal.presentationId
								? terminalFocusRequest.sequence
								: 0
						}
						bindActionContextProvider={terminalActions.bindActionContextProvider}
						closeTerminal={closeTerminal}
						createChildTerminal={
							terminalRole === 'child' ? view.childTerminalCreation(panelId)?.create : undefined
						}
						createTab={view.createTerminalTab}
						hoverFile={
							terminalFileLinks === undefined
								? undefined
								: (link) =>
										terminalFileLinks.hover(
											{ panelId, presentationId: terminal.presentationId },
											link,
										)
						}
						notifications={view.terminalNotifications}
						openFile={
							terminalFileLinks === undefined
								? undefined
								: (target, signal) =>
										terminalFileLinks.open(
											{ panelId, presentationId: terminal.presentationId },
											target,
											signal,
										)
						}
						probeFile={
							terminalFileLinks === undefined
								? undefined
								: (target, signal) =>
										terminalFileLinks.probe(
											{ panelId, presentationId: terminal.presentationId },
											target,
											signal,
										)
						}
						restoreTerminal={
							view.restoreHeldTerminal === undefined
								? undefined
								: async (directory) =>
										view.restoreHeldTerminal?.(terminal.presentationId, directory)
						}
						restoreFolderGone={view.heldFolderGone?.(terminal.presentationId) === true}
						webLinks={
							terminalWebLinks === undefined
								? undefined
								: {
										open: (url, way, signal) =>
											terminalWebLinks.open(
												{ panelId, presentationId: terminal.presentationId },
												url,
												way,
												signal,
											),
										otherWay: (url) =>
											terminalWebLinks.otherWay(
												{ panelId, presentationId: terminal.presentationId },
												url,
											),
									}
						}
						wholePath={
							terminalFileLinks === undefined
								? undefined
								: (target) =>
										terminalFileLinks.wholePath(
											{ panelId, presentationId: terminal.presentationId },
											target,
										)
						}
						onTerminalEdit={() => view.onTerminalEdit?.(terminal.presentationId)}
						onPresentationReady={(readiness) => {
							setDisplayReady((current) =>
								current?.presentationId === terminal.presentationId &&
								current.surface === TerminalSurface
									? current
									: { presentationId: terminal.presentationId, surface: TerminalSurface },
							);
							layer.reportPresentationReady(terminal.presentationId, readiness);
							reportReadiness?.(readiness);
						}}
						presentation={terminal}
						presentationMode={layer.mode}
						viewportRef={viewportRef}
					/>
				)}
			</ContextMenuTrigger>
			<WorkbenchActionContextMenuContent entries={entries} finalFocus={contextMenu.finalFocus} />
		</ContextMenu>
	);
}

/**
 * Close acts on the terminal it is invoked on: a main terminal closes its Panel with every terminal
 * the Panel holds, and a child terminal closes alone, as its bottom bar item's close does, so where
 * the Session closes no child terminal alone a child terminal offers no Close.
 */
function terminalClose(
	terminalRole: WorkbenchTerminalViewportProps['terminalRole'],
	panelId: string,
	terminal: TerminalPresentation,
	view: WorkbenchPanelWorkspaceView,
): WorkbenchTerminalSurfaceProps['closeTerminal'] {
	if (terminalRole === 'primary') return (source) => view.requestClose(panelId, source);
	if (!view.canCloseChildTerminal) return undefined;
	return () => view.closeChildTerminal(panelId, terminal.presentationId);
}
