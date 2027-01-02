import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { holdDragCursor } from '@orchbee/ui/components';
import * as React from 'react';

import { PointerDragLabel, runningPointerDrags } from '../../../pointer-drag';
import type { WorkbenchSharedPanelTerminalCreate } from '../../actions/createSharedPanelTerminal';
import type { WorkbenchCloseQuestionOption } from '../../model/createWorkbenchCloseQuestionOption';
import type { PanelWorkspaceStore } from './model/PanelWorkspaceStore';
import type { WorkbenchAgentStatusView } from '../../utils/formatWorkbenchAgentStatus';
import type { WorkbenchAuthority } from '../../types/workbench-authority';
import type { WorkbenchPanelAgentConversations } from '../../types/workbench-panel-agent-conversations';
import type { WorkbenchMachineMenu } from '../../types/workbench-machine-menu';
import type {
	WorkbenchPanelTerminalFileLinks,
	WorkbenchPanelTerminalWebLinks,
	WorkbenchTerminalNotifications,
	WorkbenchTerminalSurface,
} from '../../types/workbench-terminal-surface';
import type { WorkbenchAuthorityNoticeView } from '../../hooks/useWorkbenchAuthorityNotice';
import { WorkbenchPanelCloseDialog } from './components/workbench-panel-close-dialog/WorkbenchPanelCloseDialog';
import { WorkbenchPanelLayout } from './components/workbench-panel-layout/WorkbenchPanelLayout';
import { useWorkbenchPanelWorkspace } from './hooks/useWorkbenchPanelWorkspace';
import { useTerminalHandoffKeystrokes } from './hooks/useTerminalHandoffKeystrokes';
import { useTerminalTabPresentationHandoff } from './hooks/useTerminalTabPresentationHandoff';
import { projectTerminalTabPresentationLayers } from './model/projectTerminalTabPresentationLayers';
import { projectWorkbenchPanelWorkspaceTabView } from './model/projectWorkbenchPanelWorkspaceTabView';
import type { TerminalTabPresentationLayer } from './types/terminal-tab-presentation-layer';
import type {
	WorkbenchContentMoves,
	WorkbenchPanelWorkspaceView,
	WorkbenchChildTerminalClose,
	WorkbenchTerminalMenuBuilder,
} from './types/panel-workspace-view';
import type { WorkbenchTerminalFocusRequest } from '../../model/resolveWorkbenchFocusTarget';
import type { WorkbenchTerminalPathDrops } from '../../file-bar-host/WorkbenchTerminalPathDrops';
import type { WorkbenchTerminalSelections } from '../../file-bar-host/WorkbenchTerminalSelections';
import styles from './WorkbenchPanelWorkspace.module.css';

interface WorkbenchPanelWorkspaceProps {
	readonly onTerminalEdit?: ((presentationId: string) => void) | undefined;
	readonly actionRuntime: ActionRuntime;
	readonly authority: WorkbenchAuthority;
	readonly childTerminalCreation: WorkbenchPanelWorkspaceView['childTerminalCreation'];
	readonly terminalAgentStart?: WorkbenchPanelWorkspaceView['terminalAgentStart'];
	readonly childTerminalDrawerStart: WorkbenchPanelWorkspaceView['childTerminalDrawerStart'];
	readonly closeChildTerminal: WorkbenchChildTerminalClose;
	/** The box its question before closing offers; keep it stable across renders. */
	readonly closeQuestionOption: WorkbenchCloseQuestionOption;
	readonly createPanelTerminal: WorkbenchSharedPanelTerminalCreate;
	readonly fileTitles?: WorkbenchPanelWorkspaceView['fileTitles'];
	readonly fileViews?: WorkbenchPanelWorkspaceView['fileViews'];
	readonly focusFileContent?: WorkbenchPanelWorkspaceView['focusFileContent'];
	readonly webPageMenu: WorkbenchPanelWorkspaceView['webPageMenu'];
	readonly webPages: WorkbenchPanelWorkspaceView['webPages'];
	readonly processesPages: WorkbenchPanelWorkspaceView['processesPages'];
	readonly usagePages: WorkbenchPanelWorkspaceView['usagePages'];
	/** The window's content moves; absent where nothing offers them. */
	readonly contentMoves?: WorkbenchContentMoves | undefined;
	/** Whether the Workspace's floating window holds this Area of Tabs. */
	readonly floating?: boolean | undefined;
	readonly machineMarks: WorkbenchPanelWorkspaceView['machineMarks'];
	/** Change machine at every level, where the Session offers it. */
	readonly machineMenu?: WorkbenchMachineMenu | undefined;
	/** Terminal file links, which open in the file overlay; absent where it is not offered. */
	readonly terminalFileLinks?: WorkbenchPanelTerminalFileLinks | undefined;
	/**
	 * Terminal web links, which open as pages in the window or in the system browser; absent where the
	 * window shows no pages.
	 */
	readonly terminalWebLinks?: WorkbenchPanelTerminalWebLinks | undefined;
	readonly terminalNotifications?: WorkbenchTerminalNotifications | undefined;
	readonly panelWorkspaceStore: PanelWorkspaceStore;
	readonly parentActionScope: ActionScope;
	readonly presentationAgentStatuses: ReadonlyMap<string, WorkbenchAgentStatusView>;
	/** Shows a Panel's Agent's conversation in place of its terminal; absent where none can. */
	readonly agentConversations?: WorkbenchPanelAgentConversations | undefined;
	/** Reports a refusal or failure of an Action a person invoked, unless a surface already said it. */
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	readonly resizeChildTerminalDrawer: WorkbenchPanelWorkspaceView['resizeChildTerminalDrawer'];
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	readonly terminalAutoFocusAllowed: boolean;
	readonly terminalContextId: string;
	readonly terminalFocusRequest: WorkbenchTerminalFocusRequest | null;
	/** Gives the keyboard back to the focused Panel's shown terminal after a bottom bar action. */
	readonly requestTerminalFocus: () => void;
	/** Where the File Bar's files and folders drop on terminals; absent where it is not offered. */
	readonly terminalPathDrops?: WorkbenchTerminalPathDrops | undefined;
	/** Where Find in Files reads a focused terminal's selected text; absent where it is not offered. */
	readonly terminalSelections?: WorkbenchTerminalSelections | undefined;
	readonly terminalSurface?: WorkbenchTerminalSurface | undefined;
	readonly terminalMenuEntries: WorkbenchTerminalMenuBuilder;
}

export const WorkbenchPanelWorkspace = React.memo(function WorkbenchPanelWorkspace({
	onTerminalEdit,
	actionRuntime,
	authority,
	childTerminalCreation,
	terminalAgentStart,
	childTerminalDrawerStart,
	closeChildTerminal,
	closeQuestionOption,
	createPanelTerminal,
	fileTitles,
	fileViews,
	focusFileContent,
	webPageMenu,
	webPages,
	processesPages,
	usagePages,
	contentMoves,
	floating,
	machineMarks,
	machineMenu,
	terminalFileLinks,
	terminalNotifications,
	terminalWebLinks,
	panelWorkspaceStore,
	parentActionScope,
	presentationAgentStatuses,
	agentConversations,
	reportActionOutcome,
	requestTerminalFocus,
	resizeChildTerminalDrawer,
	shortcutLabelForAction,
	terminalAutoFocusAllowed,
	terminalContextId,
	terminalFocusRequest,
	terminalPathDrops,
	terminalSelections,
	terminalSurface,
	terminalMenuEntries,
}: WorkbenchPanelWorkspaceProps): React.ReactNode {
	const view = useWorkbenchPanelWorkspace({
		onTerminalEdit,
		actionRuntime,
		authority,
		childTerminalCreation,
		terminalAgentStart,
		childTerminalDrawerStart,
		closeChildTerminal,
		closeQuestionOption,
		createPanelTerminal,
		fileTitles,
		fileViews,
		focusFileContent,
		webPageMenu,
		webPages,
		processesPages,
		usagePages,
		contentMoves,
		floating,
		machineMarks,
		machineMenu,
		terminalFileLinks,
		terminalNotifications,
		terminalWebLinks,
		panelWorkspaceStore,
		parentActionScope,
		presentationAgentStatuses,
		agentConversations,
		reportActionOutcome,
		requestTerminalFocus,
		resizeChildTerminalDrawer,
		shortcutLabelForAction,
		terminalContextId,
		terminalMenuEntries,
		terminalPathDrops,
		terminalSelections,
	});
	const handoff = useTerminalTabPresentationHandoff({
		activeTab: view.activeTab,
		presentationScopeId: terminalContextId,
		tabs: view.state.tabs,
		terminalSurfaceAvailable: terminalSurface !== undefined,
	});
	useTerminalHandoffKeystrokes(handoff.state.kind === 'settled');
	const presentationLayers = projectTerminalTabPresentationLayers(
		view.activeTab,
		handoff.state,
		handoff.displayedTab,
	);
	const { panelDrag, releasePanelDragHold } = view;
	const heldRevision = panelDrag.released ? panelDrag.sourceRevision : null;
	const holdShown = presentationLayers.some((layer) => layer.revision === heldRevision);
	React.useLayoutEffect(() => {
		if (heldRevision !== null && !holdShown) releasePanelDragHold(heldRevision);
	}, [heldRevision, holdShown, releasePanelDragHold]);
	const draggedLabel = panelDrag.released ? null : panelDrag.ghost;
	const panelDragging = draggedLabel !== null;
	// A Panel's drag draws its own image, so it holds the cursor itself, and counts as a running
	// drag even where no carrier takes it beyond the layout.
	React.useEffect(() => {
		if (!panelDragging) return undefined;
		const releaseCursor = holdDragCursor(document);
		const endRun = runningPointerDrags(document).hold();
		return () => {
			releaseCursor();
			endRun();
		};
	}, [panelDragging]);

	return (
		<div
			aria-label={view.panelVisualSelectionLabel}
			className={styles['root']}
			data-dragging={panelDragging || undefined}
			data-panel-visual-selection-mode={view.panelVisualSelection?.mode}
			data-slot='workbench-panel-workspace'
			data-workbench-keyboard-capture={view.panelVisualSelection === null ? undefined : 'true'}
			onBlurCapture={(event) => {
				if (
					view.panelVisualSelection !== null &&
					(!(event.relatedTarget instanceof Node) ||
						!event.currentTarget.contains(event.relatedTarget))
				) {
					view.cancelPanelVisualSelection(false);
				}
			}}
			onKeyDownCapture={view.handlePanelVisualSelectionKeyDown}
			onPointerDownCapture={view.handlePanelVisualSelectionPointerDown}
			ref={view.workspaceReference}
			tabIndex={-1}
		>
			{presentationLayers.map(({ epoch, mode, revision, tab }) => {
				const layer: TerminalTabPresentationLayer = {
					epoch,
					mode,
					reportPresentationReady: (presentationId, readiness) => {
						handoff.reportPresentationReady(epoch, tab.tabId, revision, presentationId, readiness);
					},
				};
				const layerView = projectWorkbenchPanelWorkspaceTabView(view, tab, revision);
				const node = layerView.panelDrag.previewRoot ?? tab.root;
				return (
					<div
						aria-hidden={mode === 'active' ? undefined : true}
						className={styles['presentationLayer']}
						data-presentation-mode={mode}
						data-terminal-tab-id={tab.tabId}
						inert={mode === 'active' ? undefined : true}
						key={revision}
					>
						<WorkbenchPanelLayout
							layer={layer}
							node={node}
							// A terminal moved away from this window's keyboard takes it nowhere else.
							terminalAutoFocusAllowed={terminalAutoFocusAllowed && tab.keyboardWithheld !== true}
							terminalFocusRequest={terminalFocusRequest}
							terminalSurface={terminalSurface}
							view={layerView}
						/>
					</div>
				);
			})}
			{draggedLabel === null || draggedLabel.shownThere ? null : (
				<PointerDragLabel
					clientX={draggedLabel.clientX}
					clientY={draggedLabel.clientY}
					ownerDocument={document}
				>
					{draggedLabel.title}
				</PointerDragLabel>
			)}
			<WorkbenchPanelCloseDialog view={view} />
		</div>
	);
});
