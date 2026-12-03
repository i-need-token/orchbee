import { ContextMenu, ContextMenuTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import { WorkbenchActionContextMenuContent } from '../../../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import type { WorkbenchActionMenuEntry } from '../../../../../../../../types/workbench-action-menu';
import {
	getTerminalDisplayTitle,
	type TerminalPresentation,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../../../types/terminal-tab-presentation-layer';
import type {
	WorkbenchTerminalSurface,
	WorkbenchTerminalSurfaceProps,
} from '../../../../../../../../types/workbench-terminal-surface';
import type { WorkbenchTerminalFocusRequest } from '../../../../../../../../model/resolveWorkbenchFocusTarget';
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
}: WorkbenchTerminalViewportProps): React.ReactNode {
	const viewportRef = React.useRef<HTMLDivElement>(null);
	const openTerminalFile = view.openTerminalFile;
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
	const panelEntries = buildWorkbenchPanelMenuEntries({
		panelId,
		source: 'context-menu',
		split: contextMenu.split,
		takeControl: terminalActions.takeControl,
		view,
	});
	const entries: readonly WorkbenchActionMenuEntry[] =
		terminalActions.entries.length === 0
			? panelEntries
			: [
					...terminalActions.entries,
					{ id: 'terminal-product-actions', kind: 'separator' },
					...panelEntries,
				];
	// A failed child terminal's Close closes that child alone, never the main terminal with its Panel.
	let closeTerminal: WorkbenchTerminalSurfaceProps['closeTerminal'];
	if (terminalRole === 'primary') {
		closeTerminal = (source) => view.closeActiveTerminal(panelId, source);
	} else if (view.canCloseChildTerminal) {
		closeTerminal = () => view.closeChildTerminal(panelId, terminal.presentationId);
	}

	return (
		<ContextMenu
			onOpenChange={terminalActions.onMenuOpenChange}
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
						createTab={view.createTerminalTab}
						openFile={
							openTerminalFile === undefined
								? undefined
								: (target, signal) =>
										openTerminalFile(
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
						onTerminalEdit={() => view.onTerminalEdit?.(terminal.presentationId)}
						onPresentationReady={(readiness) => {
							setDisplayReady((current) =>
								current?.presentationId === terminal.presentationId &&
								current.surface === TerminalSurface
									? current
									: { presentationId: terminal.presentationId, surface: TerminalSurface },
							);
							layer.reportPresentationReady(terminal.presentationId, readiness);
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
