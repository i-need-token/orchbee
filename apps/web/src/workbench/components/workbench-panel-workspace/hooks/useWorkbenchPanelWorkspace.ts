import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type {
	ActionExecution,
	ActionInvocationSource,
	ActionRuntime,
	ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import { carryPointerDrag, PointerDragCarrier, startPointerDrag } from '../../../../pointer-drag';
import type { WorkbenchSharedPanelTerminalCreate } from '../../../actions/createSharedPanelTerminal';
import { WORKBENCH_ACTION_IDS } from '../../../actions/workbench-action-ids';
import type { WorkbenchAuthorityNoticeView } from '../../../hooks/useWorkbenchAuthorityNotice';
import { terminalCloseWarningValues } from '../../../model/terminal-close-impact';
import {
	WorkbenchTerminalBellEffectCoordinator,
	type WorkbenchTerminalBellEffect,
} from '../../../model/WorkbenchTerminalBellEffectCoordinator';
import type { WorkbenchTerminalPathDrops } from '../../../file-bar-host/WorkbenchTerminalPathDrops';
import type { WorkbenchTerminalSelections } from '../../../file-bar-host/WorkbenchTerminalSelections';
import type {
	WorkbenchPanelTerminalFileLinks,
	WorkbenchTerminalNotifications,
} from '../../../types/workbench-terminal-surface';
import type { WorkbenchMachineMenu } from '../../../types/workbench-machine-menu';
import type {
	WorkbenchAuthority,
	WorkbenchAuthorityContext,
} from '../../../types/workbench-authority';
import type { WorkbenchAgentStatusView } from '../../../utils/formatWorkbenchAgentStatus';
import { formatWorkbenchAreaPlace } from '../../../utils/formatWorkbenchAreaPlace';
import type { PanelWorkspaceStore } from '../model/PanelWorkspaceStore';
import {
	PANEL_ACTION_IDS,
	type PanelCloseInput,
	type PanelChildTerminalInput,
	type PanelContentInput,
	type PanelMoveInput,
	type PanelSplitInput,
	type PanelSwapInput,
	type PanelTargetInput,
	type PanelVisualSelectionInput,
} from '../actions/panel-action-contracts';
import {
	collectPanelLeaves,
	findPanel,
	getTerminalDisplayTitle,
	panelContentId,
	panelContentTitle,
	panelMainTerminal,
	panelShownContent,
	panelTerminalContents,
	panelTerminalPresentations,
	type PanelLayoutNode,
	type PanelSplitDirection,
	type PanelWorkspaceEvent,
	type PanelWorkspaceTransition,
	projectPanelDrag,
} from '../model/panel-workspace-state';
import {
	startPanelVisualSelection,
	transitionPanelVisualSelection,
	type PanelVisualSelectionCommand,
	type PanelVisualSelectionSession,
	type PanelVisualSelectionTransition,
} from '../model/panel-visual-selection';
import { projectTerminalTabPresentationRevision } from '../model/projectTerminalTabPresentationRevision';
import type {
	PanelDragGhost,
	PanelDropTarget,
	PanelWorkspaceMessages,
	PendingPanelClose,
	SharedSplitResize,
	WorkbenchContentMoves,
	WorkbenchPanelWorkspaceView,
	WorkbenchChildTerminalClose,
	WorkbenchTerminalMenuBuilder,
} from '../types/panel-workspace-view';
import { createPanelDragSnapshot } from '../utils/createPanelDragSnapshot';
import { buildWorkbenchContentMoveGroups } from '../utils/buildWorkbenchContentMoveGroups';
import type { WorkbenchContentMoveMenuTarget } from '../../../model/WorkbenchMoveMenu';
import type { WorkbenchDragHover } from '../../../model/WorkbenchDragHover';
import type { WorkbenchFloatDrop } from '../../../model/WorkbenchFloatDrop';
import {
	WORKBENCH_CONTENT_DRAG,
	WORKBENCH_PANEL_DRAG,
	type WorkbenchPanelDragPayload,
} from '../../../model/workbench-content-drag';
import { getPanelBodyDropDirection } from '../utils/getPanelBodyDropDirection';
import { getPanelDropDirection, type PanelDropEdges } from '../utils/getPanelDropDirection';
import { useWorkbenchPanelActions } from './useWorkbenchPanelActions';
import { workbenchActionNotAppliedDescriptor } from '../../../actions/workbenchActionNotAppliedDescriptor';

interface UseWorkbenchPanelWorkspaceOptions {
	readonly onTerminalEdit?: ((presentationId: string) => void) | undefined;
	readonly actionRuntime: ActionRuntime;
	readonly authority: WorkbenchAuthority;
	readonly childTerminalCreation: WorkbenchPanelWorkspaceView['childTerminalCreation'];
	readonly childTerminalDrawerStart: WorkbenchPanelWorkspaceView['childTerminalDrawerStart'];
	readonly closeChildTerminal: WorkbenchChildTerminalClose;
	/** Gives the keyboard back to the focused Panel's shown terminal. */
	readonly requestTerminalFocus: () => void;
	readonly createPanelTerminal: WorkbenchSharedPanelTerminalCreate;
	readonly attachFileContent?: WorkbenchPanelWorkspaceView['attachFileContent'];
	readonly focusFileContent?: WorkbenchPanelWorkspaceView['focusFileContent'];
	readonly revealFileContent?: WorkbenchPanelWorkspaceView['revealFileContent'];
	/** The window's content moves; absent where nothing offers them. */
	readonly contentMoves?: WorkbenchContentMoves | undefined;
	/** Whether this Area of Tabs is a floating window. */
	readonly floating?: boolean | undefined;
	readonly machineMarks: WorkbenchPanelWorkspaceView['machineMarks'];
	/** Change machine at every level, where the Session offers it. */
	readonly machineMenu?: WorkbenchMachineMenu | undefined;
	/** Terminal file links, which open in the file overlay; absent where it is not offered. */
	readonly terminalFileLinks?: WorkbenchPanelTerminalFileLinks | undefined;
	readonly terminalNotifications?: WorkbenchTerminalNotifications | undefined;
	readonly panelWorkspaceStore: PanelWorkspaceStore;
	readonly parentActionScope: ActionScope;
	readonly presentationAgentStatuses: ReadonlyMap<string, WorkbenchAgentStatusView>;
	/** The file contents with unsaved edits, whose content tabs show a dot; none when absent. */
	readonly unsavedContents?: ReadonlySet<string> | undefined;
	/** Reports a refusal or failure of an Action a person invoked, unless a surface already said it. */
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	readonly resizeChildTerminalDrawer: WorkbenchPanelWorkspaceView['resizeChildTerminalDrawer'];
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	readonly terminalContextId: string;
	/** Where the File Bar's files and folders drop on terminals; absent where it is not offered. */
	readonly terminalPathDrops?: WorkbenchTerminalPathDrops | undefined;
	/** Where Find in Files reads a focused terminal's selected text; absent where it is not offered. */
	readonly terminalSelections?: WorkbenchTerminalSelections | undefined;
	readonly terminalMenuEntries: WorkbenchTerminalMenuBuilder;
}

interface PanelDragSession {
	readonly captureElement: HTMLElement;
	/** The place to float the Panel, where a release there or with Alt makes it a floating window. */
	readonly float: WorkbenchFloatDrop | null;
	/**
	 * What the drop targets read of the Panel: those outside the Tab's layout, such as an Area's Tab
	 * row, which takes it as a new Tab, and any other Panel's title bar and middle, its own Tab's
	 * included, which take its contents; null where Panels move only within their Tab.
	 */
	readonly elsewhere: Omit<WorkbenchPanelDragPayload, 'heldByItsTab'> | null;
	/**
	 * Which edges of a Panel take the drop as a split; with the quarters, those of its body, as its
	 * title bar and middle take its contents.
	 */
	readonly edges: PanelDropEdges;
	readonly grabOffsetX: number;
	readonly grabOffsetY: number;
	/** Shows the Tabs and Workspaces the drag rests over; null where Panels move only within their Tab. */
	readonly hover: WorkbenchDragHover | null;
	/** The Panel's name, beside the pointer once the drag leaves this layout. */
	readonly label: string;
	/**
	 * The move a drop outside the Tab's layout sent, null until one does: a floating window the
	 * Panel alone filled stays aside until it settles.
	 */
	readonly landing: { completion: ActionExecution['completion'] | null };
	readonly panelId: string;
	readonly pointerId: number;
	readonly previewHeight: number;
	readonly previewScale: number;
	readonly previewWidth: number;
	readonly sourceElement: HTMLElement;
	readonly sourceHeight: number;
	readonly sourceRevision: string;
	readonly sourceRoot: PanelLayoutNode;
	readonly sourceWidth: number;
	readonly startX: number;
	readonly startY: number;
	readonly tabId: string;
	readonly workspaceElement: HTMLElement;
}

type ActiveTabPanelWorkspaceEvent = Exclude<PanelWorkspaceEvent, { type: 'tabs-reconciled' }>;
type ActiveTabPanelWorkspaceEventInput = ActiveTabPanelWorkspaceEvent extends infer Event
	? Event extends { readonly tabId: string }
		? Omit<Event, 'tabId'>
		: never
	: never;

const PANEL_DRAG_PREVIEW_MAX_HEIGHT_PX = 192;
const PANEL_DRAG_PREVIEW_MAX_WIDTH_PX = 320;
const EMPTY_PANEL_DRAG: WorkbenchPanelWorkspaceView['panelDrag'] = Object.freeze({
	draggingPanelId: null,
	dropTarget: null,
	emptiesWindow: false,
	ghost: null,
	previewRoot: null,
	sourceRevision: null,
});
const subscribeToNothing = (): (() => void) => () => undefined;

/** Whether two readings of an open close question would show the same words. */
function isSamePanelClose(left: PendingPanelClose, right: PendingPanelClose): boolean {
	return (
		left.dissolvesTab === right.dissolvesTab &&
		left.tabTitle === right.tabTitle &&
		left.targets.length === right.targets.length &&
		left.targets.every(
			(target, index) =>
				target.id === right.targets[index]?.id && target.name === right.targets[index]?.name,
		)
	);
}
const noMoveTarget = (): WorkbenchContentMoveMenuTarget | null => null;
const NO_UNSAVED_CONTENTS: ReadonlySet<string> = new Set();
/** A divider's release is not an Action anyone can cancel: it settles once, with what it submitted. */
const SPLIT_RATIO_CONTEXT: WorkbenchAuthorityContext = {
	markCommitted: () => undefined,
	signal: new AbortController().signal,
};

export function useWorkbenchPanelWorkspace({
	onTerminalEdit,
	actionRuntime,
	authority,
	childTerminalCreation,
	childTerminalDrawerStart,
	closeChildTerminal,
	requestTerminalFocus,
	createPanelTerminal,
	attachFileContent,
	focusFileContent,
	revealFileContent,
	contentMoves,
	floating = false,
	machineMarks,
	machineMenu,
	terminalFileLinks,
	terminalNotifications,
	panelWorkspaceStore,
	parentActionScope,
	presentationAgentStatuses,
	reportActionOutcome,
	resizeChildTerminalDrawer,
	shortcutLabelForAction,
	terminalContextId,
	unsavedContents = NO_UNSAVED_CONTENTS,
	terminalMenuEntries,
	terminalPathDrops,
	terminalSelections,
}: UseWorkbenchPanelWorkspaceOptions): WorkbenchPanelWorkspaceView {
	const intl = useOrchbeeIntl();
	const workspaceReference = React.useRef<HTMLDivElement>(null);
	const [terminalBellEffectCoordinator] = React.useState(
		() => new WorkbenchTerminalBellEffectCoordinator(),
	);
	const store = panelWorkspaceStore;
	const state = React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
	const activeTabId = React.useSyncExternalStore(
		store.subscribe,
		store.getActiveTabId,
		store.getActiveTabId,
	);
	const [pendingClose, setPendingClose] = React.useState<PendingPanelClose | null>(null);
	const [panelVisualSelection, setPanelVisualSelection] =
		React.useState<PanelVisualSelectionSession | null>(null);
	const pendingPanelFocusRestoreIdRef = React.useRef<string | null>(null);
	const pendingConfirmationRef = React.useRef<((accepted: boolean) => void) | null>(null);
	const [panelDragSession, setPanelDragSession] = React.useState<PanelDragSession | null>(null);
	const [panelDrag, setPanelDrag] =
		React.useState<WorkbenchPanelWorkspaceView['panelDrag']>(EMPTY_PANEL_DRAG);
	const admitTerminalBellEffect = useMemoizedFn((event: WorkbenchTerminalBellEffect): boolean =>
		terminalBellEffectCoordinator.admit(event),
	);
	const activeTab = state.tabs.find((tab) => tab.tabId === activeTabId) ?? null;
	const panelCount = activeTab === null ? 0 : collectPanelLeaves(activeTab.root).length;
	const moveMenu = contentMoves?.menu;
	const openedMove = React.useSyncExternalStore(
		moveMenu?.subscribe ?? subscribeToNothing,
		moveMenu?.getSnapshot ?? noMoveTarget,
		moveMenu?.getSnapshot ?? noMoveTarget,
	);
	// A Move to menu whose content left this Area's active Tab closes, since nothing would show it.
	React.useEffect(() => {
		if (openedMove === null || openedMove.terminalContextId !== terminalContextId) return;
		const panel =
			activeTab?.tabId === openedMove.tabId ? findPanel(activeTab.root, openedMove.panelId) : null;
		if (
			panel?.contents.some((content) => panelContentId(content) === openedMove.contentId) !== true
		) {
			moveMenu?.close();
		}
	}, [activeTab, moveMenu, openedMove, terminalContextId]);
	const displayedRoot = panelDrag.previewRoot ?? activeTab?.root ?? null;
	// A drag places a Panel among the ones it started from. A publication that only changes sizes or
	// names leaves those in place, and anything else leaves nothing for it to mean here; one that
	// shows another Tab lets a drag that has moved go on by itself, as the drag's effect does.
	React.useLayoutEffect(() => {
		if (
			panelDragSession === null ||
			(panelDragSession.tabId === activeTabId &&
				panelDragSession.sourceRevision ===
					projectTerminalTabPresentationRevision(terminalContextId, activeTab))
		) {
			return;
		}
		setPanelDragSession(null);
		setPanelDrag(EMPTY_PANEL_DRAG);
	}, [activeTab, activeTabId, panelDragSession, terminalContextId]);
	const messages = React.useMemo<PanelWorkspaceMessages>(
		() => ({
			cancel: intl.formatMessage(workbenchMessages.panelCancel),
			childPresentationsLabel: intl.formatMessage(workbenchMessages.panelChildTerminalsLabel),
			close: intl.formatMessage(workbenchMessages.panelClose),
			rename: intl.formatMessage(workbenchMessages.panelRenameMenu),
			closeLastPanel: intl.formatMessage(workbenchMessages.panelCloseLastPanel),
			closeTab: (tab) => intl.formatMessage(workbenchMessages.panelCloseTab, { tab }),
			closeTitle: intl.formatMessage(workbenchMessages.panelCloseTitle),
			closeChildTerminal: (name) =>
				intl.formatMessage(workbenchMessages.panelChildTerminalClose, { name }),
			closeContent: (name) => intl.formatMessage(workbenchMessages.panelContentClose, { name }),
			revealContentInFileBar: intl.formatMessage(workbenchMessages.contentRevealInFileBar),
			contentsLabel: intl.formatMessage(workbenchMessages.panelContentsLabel),
			contentsOverflow: (count) =>
				intl.formatMessage(workbenchMessages.panelContentsOverflow, { count }),
			contentsOverflowLabel: (count) =>
				intl.formatMessage(workbenchMessages.panelContentsOverflowLabel, { count }),
			collapseChildTerminal: intl.formatMessage(workbenchMessages.panelChildTerminalCollapse),
			closeWarning: (impact) =>
				intl.formatMessage(
					workbenchMessages.terminalCloseWarning,
					terminalCloseWarningValues(impact),
				),
			maximize: intl.formatMessage(workbenchMessages.panelMenuMaximize),
			more: intl.formatMessage(workbenchMessages.panelMore),
			newChildTerminal: intl.formatMessage(workbenchMessages.panelNewChildTerminal),
			overflow: (count) =>
				intl.formatMessage(workbenchMessages.panelChildTerminalsOverflow, { count }),
			overflowLabel: (count) =>
				intl.formatMessage(workbenchMessages.panelChildTerminalsOverflowLabel, { count }),
			restore: intl.formatMessage(workbenchMessages.panelMenuRestore),
			startInNewChildTerminal: intl.formatMessage(workbenchMessages.panelStartInNewChildTerminal),
			splitBelow: intl.formatMessage(workbenchMessages.panelSplitBelow),
			splitRight: intl.formatMessage(workbenchMessages.panelSplitRight),
			contentMove: intl.formatMessage(workbenchMessages.contentMoveMenu),
			contentMoveAction: intl.formatMessage(workbenchMessages.contentMoveAction),
			contentMoveRows: {
				aloneInTab: intl.formatMessage(workbenchMessages.contentMoveAloneInTab),
				aloneInWindow: intl.formatMessage(workbenchMessages.contentMoveAloneInWindow),
				area: intl.formatMessage(workbenchMessages.contentMoveArea),
				float: intl.formatMessage(workbenchMessages.contentMoveFloat),
				floatingWindow: intl.formatMessage(workbenchMessages.floatingWindowLabel),
				intoTab: intl.formatMessage(workbenchMessages.contentMoveIntoTab),
				joinPanel: intl.formatMessage(workbenchMessages.contentMoveJoinPanel),
				layout: intl.formatMessage(workbenchMessages.contentMoveLayout),
				maximized: intl.formatMessage(workbenchMessages.contentMoveMaximized),
				workspace: intl.formatMessage(workbenchMessages.contentMoveWorkspace),
				newTab: intl.formatMessage(workbenchMessages.contentMoveNewTab),
				noOtherPanel: intl.formatMessage(workbenchMessages.contentMoveNoOtherPanel),
				noOtherTab: intl.formatMessage(workbenchMessages.contentMoveNoOtherTab),
				onlyContent: intl.formatMessage(workbenchMessages.contentMoveOnlyContent),
				place: (place) => formatWorkbenchAreaPlace(intl, place),
				splitBelow: intl.formatMessage(workbenchMessages.contentMoveSplitBelow),
				splitRight: intl.formatMessage(workbenchMessages.contentMoveSplitRight),
			},
			floatPanel: intl.formatMessage(workbenchMessages.panelFloat),
			panelAlreadyFloating: intl.formatMessage(workbenchMessages.panelAlreadyFloating),
			newContentTerminal: intl.formatMessage(workbenchMessages.panelNewContentTerminal),
			contentDrop: {
				join: (name) => intl.formatMessage(workbenchMessages.contentDropJoin, { name }),
				reorder: intl.formatMessage(workbenchMessages.contentDropReorder),
				splitAbove: intl.formatMessage(workbenchMessages.contentDropSplitAbove),
				splitBelow: intl.formatMessage(workbenchMessages.contentDropSplitBelow),
				splitLeft: intl.formatMessage(workbenchMessages.contentDropSplitLeft),
				splitRight: intl.formatMessage(workbenchMessages.contentDropSplitRight),
			},
			visualSelectionFocusLabel: intl.formatMessage(
				workbenchMessages.panelVisualSelectionFocusLabel,
			),
			visualSelectionFocusTarget: (label) =>
				intl.formatMessage(workbenchMessages.panelVisualSelectionFocusTarget, { label }),
			visualSelectionSwapLabel: intl.formatMessage(workbenchMessages.panelVisualSelectionSwapLabel),
			visualSelectionSwapTarget: (label) =>
				intl.formatMessage(workbenchMessages.panelVisualSelectionSwapTarget, { label }),
		}),
		[intl],
	);
	const transitionForActiveTab = useMemoizedFn(
		(event: ActiveTabPanelWorkspaceEventInput): PanelWorkspaceTransition | null => {
			const tabId = store.getActiveTabId();
			return tabId === null ? null : store.transition({ ...event, tabId });
		},
	);
	const operations = React.useMemo(
		() => ({
			activateChildTerminal: (panelId: string, childPresentationId: TerminalPresentationId) =>
				transitionForActiveTab({
					childPresentationId,
					panelId,
					type: 'child-terminal-activated',
				}),
			focusPanel: (panelId: string) => transitionForActiveTab({ panelId, type: 'panel-focused' }),
			showContent: (panelId: string, contentId: string) =>
				transitionForActiveTab({ contentId, panelId, type: 'content-shown' }),
			showPrimaryTerminal: (panelId: string) =>
				transitionForActiveTab({ panelId, type: 'primary-terminal-shown' }),
			startPanelVisualSelection: (panelId: string, mode: PanelVisualSelectionInput['mode']) => {
				if (pendingClose !== null || panelDragSession !== null || panelVisualSelection !== null) {
					return false;
				}
				const tabId = store.getActiveTabId();
				const tab = store.getSnapshot().tabs.find((candidate) => candidate.tabId === tabId);
				if (tabId === null || tab === undefined) {
					return false;
				}
				const result = startPanelVisualSelection({
					maximizedPanelId: tab.maximizedPanelId,
					mode,
					root: tab.root,
					sourcePanelId: panelId,
					tabId,
				});
				if (result.kind !== 'started') {
					return false;
				}
				setPanelVisualSelection(result.session);
				return true;
			},
			togglePanelMaximization: (panelId: string) =>
				transitionForActiveTab({ panelId, type: 'panel-maximization-toggled' }),
		}),
		[panelDragSession, panelVisualSelection, pendingClose, store, transitionForActiveTab],
	);
	const panelActions = useWorkbenchPanelActions({
		activeTab,
		authority,
		createPanelTerminal,
		machineMarks,
		operations,
		panelCount,
		parentScope: parentActionScope,
		runtime: actionRuntime,
		terminalContextId,
	});
	const executePanelAction: typeof panelActions.execute = (actionId, input, source) =>
		reportActionOutcome(
			source,
			() => panelActions.execute(actionId, input, source),
			workbenchActionNotAppliedDescriptor(actionId),
		);
	const commitSplitRatio = useMemoizedFn(
		async (splitId: string, leadingWeight: number): Promise<void> => {
			const tabId = store.getActiveTabId();
			if (tabId === null) return;
			await authority.change(SPLIT_RATIO_CONTEXT, {
				leadingWeight,
				splitId,
				tabId,
				terminalContextId,
				type: 'split-ratio-set',
			});
		},
	);
	const minimumSplitPercent = authority.minimumSplitPercent;
	const heldRestores = authority.heldRestores;
	// The held terminals whose last start in their saved folder found it gone, which then offer the
	// home folder too, as the TUI's placeholders do.
	const [heldFoldersGone, setHeldFoldersGone] = React.useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const sharedSplitResize = React.useMemo<SharedSplitResize>(
		() => ({ commit: commitSplitRatio, minimumChildPercent: minimumSplitPercent }),
		[commitSplitRatio, minimumSplitPercent],
	);
	const revalidatePanelVisualSelection = useMemoizedFn(
		(session: PanelVisualSelectionSession): PanelVisualSelectionTransition => {
			const currentActiveTabId = store.getActiveTabId();
			const tab = store
				.getSnapshot()
				.tabs.find((candidate) => candidate.tabId === currentActiveTabId);
			return transitionPanelVisualSelection(session, {
				activeTabId: currentActiveTabId,
				focusedPanelId: tab?.focusedPanelId ?? null,
				maximizedPanelId: tab?.maximizedPanelId ?? null,
				root: tab?.root ?? null,
				type: 'workspace-revalidated',
			});
		},
	);
	const executePanelVisualSelectionCommand = useMemoizedFn(
		(command: PanelVisualSelectionCommand, source: 'keyboard' | 'pointer'): boolean => {
			const execution =
				command.kind === 'focus'
					? executePanelAction(
							PANEL_ACTION_IDS.focus,
							{ panelId: command.targetPanelId } satisfies PanelTargetInput,
							source,
						)
					: executePanelAction(
							PANEL_ACTION_IDS.swap,
							{
								panelId: command.sourcePanelId,
								targetPanelId: command.targetPanelId,
							} satisfies PanelSwapInput,
							source,
						);
			const result = execution.getSnapshot().result;
			// Still with the authority, which reports its own refusal, is not a failure yet.
			return result === null || result.kind === 'completed' || result.kind === 'unchanged';
		},
	);
	const applyPanelVisualSelectionTransition = useMemoizedFn(
		(
			session: PanelVisualSelectionSession,
			transition: PanelVisualSelectionTransition,
			source: 'keyboard' | 'pointer',
		): void => {
			if (transition.kind === 'active') {
				if (transition.outcome === 'updated') {
					setPanelVisualSelection(transition.session);
				}
				return;
			}

			let restorePanelId = transition.restorePanelId;
			if (transition.command !== null) {
				const revalidation = revalidatePanelVisualSelection(session);
				if (
					revalidation.kind === 'closed' ||
					!executePanelVisualSelectionCommand(transition.command, source)
				) {
					restorePanelId = null;
				}
			}
			pendingPanelFocusRestoreIdRef.current = restorePanelId;
			setPanelVisualSelection(null);
		},
	);
	const cancelPanelVisualSelection = useMemoizedFn((restoreSourceFocus: boolean): void => {
		if (panelVisualSelection === null) {
			return;
		}
		applyPanelVisualSelectionTransition(
			panelVisualSelection,
			transitionPanelVisualSelection(panelVisualSelection, {
				restoreSourceFocus,
				type: 'cancelled',
			}),
			'keyboard',
		);
	});
	const handlePanelVisualSelectionKeyDown = useMemoizedFn(
		(event: React.KeyboardEvent<HTMLDivElement>): void => {
			if (panelVisualSelection === null) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			applyPanelVisualSelectionTransition(
				panelVisualSelection,
				transitionPanelVisualSelection(panelVisualSelection, {
					code: event.code,
					isComposing: event.nativeEvent.isComposing,
					repeat: event.repeat,
					type: 'key-pressed',
				}),
				'keyboard',
			);
		},
	);
	const handlePanelVisualSelectionPointerDown = useMemoizedFn(
		(event: React.PointerEvent<HTMLDivElement>): void => {
			if (panelVisualSelection === null) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			const targetElement =
				event.target instanceof Element
					? event.target.closest('[data-panel-visual-selection-target="true"]')
					: null;
			const targetPanelId =
				targetElement instanceof HTMLElement ? targetElement.dataset['panelId'] : undefined;
			const transition =
				event.button === 0 && targetPanelId !== undefined
					? transitionPanelVisualSelection(panelVisualSelection, {
							panelId: targetPanelId,
							type: 'target-selected',
						})
					: transitionPanelVisualSelection(panelVisualSelection, {
							restoreSourceFocus: true,
							type: 'cancelled',
						});
			applyPanelVisualSelectionTransition(panelVisualSelection, transition, 'pointer');
		},
	);

	React.useLayoutEffect(() => {
		if (panelVisualSelection === null) {
			return;
		}
		if (pendingClose !== null || panelDragSession !== null) {
			setPanelVisualSelection(null);
			return;
		}
		const revalidation = revalidatePanelVisualSelection(panelVisualSelection);
		if (revalidation.kind === 'closed') {
			setPanelVisualSelection(null);
		}
	}, [
		activeTabId,
		panelDragSession,
		panelVisualSelection,
		pendingClose,
		revalidatePanelVisualSelection,
		state.tabs,
	]);
	React.useLayoutEffect(() => {
		if (panelVisualSelection !== null) {
			workspaceReference.current?.focus({ preventScroll: true });
		}
	}, [panelVisualSelection, workspaceReference]);
	React.useLayoutEffect(() => {
		const panelId = pendingPanelFocusRestoreIdRef.current;
		if (panelVisualSelection !== null || panelId === null) {
			return;
		}
		pendingPanelFocusRestoreIdRef.current = null;
		const workspaceElement = workspaceReference.current;
		if (workspaceElement === null) {
			return;
		}
		const viewports = workspaceElement.querySelectorAll<HTMLElement>(
			'[data-presentation-mode="active"] [data-slot="workbench-terminal-viewport"][data-terminal-displayed]',
		);
		const viewport = [...viewports].find((element) => element.dataset['panelId'] === panelId);
		const focusTarget =
			viewport?.querySelector<HTMLElement>('textarea, [role="textbox"]') ?? viewport;
		focusTarget?.focus({ preventScroll: true });
	}, [panelVisualSelection, workspaceReference]);
	React.useEffect(() => {
		if (panelVisualSelection === null) {
			return;
		}
		const workspaceElement = workspaceReference.current;
		if (workspaceElement === null) {
			return;
		}
		const ownerDocument = workspaceElement.ownerDocument;
		const handlePointerDown = (event: PointerEvent) => {
			if (!(event.target instanceof Node) || workspaceElement.contains(event.target)) {
				return;
			}
			cancelPanelVisualSelection(false);
		};
		const handleWindowBlur = () => cancelPanelVisualSelection(false);
		ownerDocument.addEventListener('pointerdown', handlePointerDown, true);
		ownerDocument.defaultView?.addEventListener('blur', handleWindowBlur);
		return () => {
			ownerDocument.removeEventListener('pointerdown', handlePointerDown, true);
			ownerDocument.defaultView?.removeEventListener('blur', handleWindowBlur);
		};
	}, [cancelPanelVisualSelection, panelVisualSelection, workspaceReference]);
	React.useEffect(() => {
		const registration = actionRuntime.registerConfirmationPresenter(
			panelActions.scope,
			(confirmation, invocation, signal) => {
				const tabId = store.getActiveTabId();
				const ended = confirmation.description.values?.['ended'];
				const running = confirmation.description.values?.['running'];
				if (
					invocation.target?.type !== 'panel' ||
					typeof ended !== 'number' ||
					typeof running !== 'number'
				) {
					return false;
				}
				const panelId = invocation.target.id;
				// The question keeps its Panel, and names what closing it closes as the layout stands.
				const read = (): PendingPanelClose | null => {
					const tab = store.getSnapshot().tabs.find((candidate) => candidate.tabId === tabId);
					const panel = tab === undefined ? null : findPanel(tab.root, panelId);
					const tabTitle = tab === undefined ? null : store.getTabTitle(tab.tabId);
					if (tab === undefined || panel === null || tabTitle === null) return null;
					return {
						dissolvesTab: collectPanelLeaves(tab.root).length === 1,
						impact: { ended, running },
						panelId,
						tabTitle,
						targets: panel.contents.map((content) => ({
							id: panelContentId(content),
							name: panelContentTitle(content),
						})),
					};
				};
				const close = read();
				if (close === null) return false;
				return new Promise<boolean>((resolve) => {
					pendingConfirmationRef.current?.(false);
					let settled = false;
					let shown = close;
					const unsubscribe = store.subscribe(() => {
						const next = read();
						if (next === null || isSamePanelClose(next, shown)) return;
						shown = next;
						setPendingClose(next);
					});
					const finish = (accepted: boolean) => {
						if (settled) {
							return;
						}
						settled = true;
						unsubscribe();
						signal.removeEventListener('abort', onAbort);
						if (pendingConfirmationRef.current === finish) {
							pendingConfirmationRef.current = null;
							setPendingClose(null);
						}
						resolve(accepted);
					};
					const onAbort = () => finish(false);
					pendingConfirmationRef.current = finish;
					setPendingClose(close);
					signal.addEventListener('abort', onAbort, { once: true });
				});
			},
		);
		return () => {
			registration.dispose();
			pendingConfirmationRef.current?.(false);
		};
	}, [actionRuntime, panelActions.scope, store]);
	const movePanel = useMemoizedFn(
		(panelId: string, targetPanelId: string, direction: PanelSplitDirection) =>
			executePanelAction(
				PANEL_ACTION_IDS.move,
				{ direction, panelId, targetPanelId } satisfies PanelMoveInput,
				'pointer',
			),
	);
	const readActiveTabId = useMemoizedFn(() => store.getActiveTabId());
	const releasePanelDragHold = useMemoizedFn((sourceRevision: string) => {
		setPanelDrag((current) =>
			current.sourceRevision === sourceRevision ? EMPTY_PANEL_DRAG : current,
		);
	});
	const floatDraggedPanel = useMemoizedFn((panelId: string, tabId: string) => {
		reportActionOutcome('pointer', () =>
			actionRuntime.execute(
				WORKBENCH_ACTION_IDS.floatPanel,
				{ panelId, tabId, terminalContextId },
				{ scope: panelActions.scope, source: 'pointer' },
			),
		);
	});
	const startPanelDrag = useMemoizedFn(
		(panelId: string, event: React.PointerEvent<HTMLElement>) => {
			const sourceRevision = projectTerminalTabPresentationRevision(terminalContextId, activeTab);
			// A floating window's only Panel of its only Tab already floats.
			const float =
				authority.changeAreas === undefined ||
				contentMoves === undefined ||
				(floating && state.tabs.length === 1 && panelCount === 1)
					? null
					: contentMoves.float;
			const hover = authority.changeAreas === undefined ? null : (contentMoves?.hover ?? null);
			if (
				event.button !== 0 ||
				panelDragSession !== null ||
				panelDrag.draggingPanelId !== null ||
				panelVisualSelection !== null ||
				activeTab === null ||
				activeTab.maximizedPanelId !== null ||
				sourceRevision === null ||
				// A Panel alone in its Tab still goes to another Tab or Area of Tabs where the
				// Session serves the Area commands, as a floating window's only Panel goes into the
				// layout.
				(panelCount < 2 && float === null && hover === null)
			) {
				return;
			}
			const panel = findPanel(activeTab.root, panelId);
			const workspaceElement = event.currentTarget.closest(
				'[data-slot="workbench-panel-workspace"]',
			);
			const sourceElement = event.currentTarget.closest('[data-slot="workbench-panel"]');
			if (
				panel === null ||
				!(sourceElement instanceof HTMLElement) ||
				!(workspaceElement instanceof HTMLElement)
			) {
				return;
			}
			const sourceBounds = sourceElement.getBoundingClientRect();
			if (sourceBounds.width <= 0 || sourceBounds.height <= 0) {
				return;
			}
			const previewScale = Math.min(1, PANEL_DRAG_PREVIEW_MAX_WIDTH_PX / sourceBounds.width);
			const previewHeight = Math.min(
				sourceBounds.height * previewScale,
				PANEL_DRAG_PREVIEW_MAX_HEIGHT_PX,
			);
			event.preventDefault();
			workspaceElement.setPointerCapture(event.pointerId);
			const { tabId } = activeTab;
			const source = { panelId, tabId, terminalContextId };
			// The Workbench's scope outlives this Area, which a rest over another Workspace hides.
			const options = { scope: parentActionScope, source: 'pointer' } as const;
			const landing: PanelDragSession['landing'] = { completion: null };
			setPanelDragSession({
				captureElement: workspaceElement,
				// With the Area commands a Panel's edges take its quarters, as a content's do.
				edges: hover === null ? 'wide' : 'quarters',
				elsewhere:
					hover === null
						? null
						: {
								aloneInTab: panelCount === 1,
								aloneInWindow: floating && panelCount === 1 && state.tabs.length === 1,
								move: (destination) => {
									switch (destination.kind) {
										case 'float':
											landing.completion = reportActionOutcome('pointer', () =>
												actionRuntime.execute(WORKBENCH_ACTION_IDS.floatPanel, source, options),
											).completion;
											return;
										case 'new-tab':
											landing.completion = reportActionOutcome('pointer', () =>
												actionRuntime.execute(
													WORKBENCH_ACTION_IDS.movePanelToNewTab,
													{
														...source,
														...(destination.index === undefined
															? {}
															: { index: destination.index }),
														targetTerminalContextId:
															destination.terminalContextId ?? terminalContextId,
													},
													options,
												),
											).completion;
											return;
										case 'panel':
											landing.completion = reportActionOutcome('pointer', () =>
												actionRuntime.execute(
													WORKBENCH_ACTION_IDS.movePanelIntoPanel,
													{
														...source,
														...(destination.index === undefined
															? {}
															: { index: destination.index }),
														targetPanelId: destination.panelId,
														targetTabId: destination.tabId,
														targetTerminalContextId:
															destination.terminalContextId ?? terminalContextId,
													},
													options,
												),
											).completion;
											return;
										case 'split': {
											const { targetPanelId } = destination;
											if (targetPanelId === undefined) return;
											landing.completion = reportActionOutcome('pointer', () =>
												actionRuntime.execute(
													WORKBENCH_ACTION_IDS.movePanelToTab,
													{
														...source,
														direction: destination.direction,
														targetPanelId,
														targetTabId: destination.tabId,
														targetTerminalContextId:
															destination.terminalContextId ?? terminalContextId,
													},
													options,
												),
											).completion;
										}
									}
								},
								panelId,
								tabId,
								terminalContextId,
							},
				float,
				grabOffsetX: (event.clientX - sourceBounds.left) * previewScale,
				grabOffsetY: (event.clientY - sourceBounds.top) * previewScale,
				hover,
				label: panelContentTitle(panelShownContent(panel)),
				landing,
				panelId,
				pointerId: event.pointerId,
				previewHeight,
				previewScale,
				previewWidth: sourceBounds.width * previewScale,
				sourceElement,
				sourceHeight: sourceBounds.height,
				sourceRevision,
				sourceRoot: activeTab.root,
				sourceWidth: sourceBounds.width,
				startX: event.clientX,
				startY: event.clientY,
				tabId: activeTab.tabId,
				workspaceElement,
			});
		},
	);

	React.useEffect(() => {
		if (panelDragSession === null) {
			return;
		}
		const ownerDocument = panelDragSession.captureElement.ownerDocument;
		const view = ownerDocument.defaultView;
		let dragStarted = false;
		let dropTarget: PanelDropTarget | null = null;
		let finished = false;
		// Whether the drag left this layout, which no longer shows its Tab, and goes on by itself.
		let free = false;
		// Whether a release floats the Panel: over the place to float it, or with Alt held.
		let altHeld = false;
		let overFloat = false;
		let floats = false;
		let endFloat: (() => void) | null = null;
		// Ends what the drag's rests over Tabs and Workspaces showed, saying whether it dropped.
		let endHover: ((dropped: boolean) => void) | null = null;
		let frame: number | null = null;
		let attached = true;
		const { float } = panelDragSession;
		const updateFloat = () => {
			floats = endFloat !== null && (altHeld || overFloat);
			float?.light(floats);
		};
		let mountSnapshot: PanelDragGhost['mountSnapshot'] | null = null;
		let previewRoot: PanelLayoutNode | null = null;
		// The places outside the Tab's layout that take the Panel, such as a Tab row, hear it through
		// the drop targets a content's drag reaches, on every frame, so a still pointer rests there; the
		// ghost stands for the label.
		let elsewhere: PointerDragCarrier | null = null;
		const tick = () => {
			if (view === null || elsewhere === null) return;
			frame = view.requestAnimationFrame(tick);
			elsewhere.follow();
			releaseHidden();
		};
		const followElsewhere = (event: PointerEvent) => {
			const { elsewhere: payload } = panelDragSession;
			if (payload === null) return;
			if (elsewhere === null) {
				elsewhere = new PointerDragCarrier({
					cargo: WORKBENCH_PANEL_DRAG.carry(
						{ ...payload, heldByItsTab: () => !free },
						panelDragSession.label,
					),
					label: 'never',
					ownerDocument,
					pointer: event,
				});
				if (view !== null) frame = view.requestAnimationFrame(tick);
				return;
			}
			elsewhere.move(event);
			elsewhere.follow();
		};
		/** Takes down what this layout showed and heard for the drag. */
		const detach = () => {
			if (!attached) return;
			attached = false;
			ownerDocument.removeEventListener('pointermove', handlePointerMove);
			ownerDocument.removeEventListener('pointerup', handlePointerUp);
			view?.removeEventListener('keydown', handleKey, true);
			view?.removeEventListener('keyup', handleKey, true);
			ownerDocument.removeEventListener('pointercancel', handlePointerCancel);
			panelDragSession.captureElement.removeEventListener(
				'lostpointercapture',
				handleLostPointerCapture,
			);
			if (frame !== null) view?.cancelAnimationFrame(frame);
			frame = null;
			float?.light(false);
			if (panelDragSession.captureElement.hasPointerCapture(panelDragSession.pointerId)) {
				panelDragSession.captureElement.releasePointerCapture(panelDragSession.pointerId);
			}
		};
		/**
		 * Hands a running drag this layout no longer shows the Tab of to the window, which carries it
		 * on to the drop targets with the Panel's name beside the pointer, as a rest over another Tab or
		 * Workspace needs. Returns false where it cannot go on: before it moves, where Panels move only
		 * within their Tab, or once it ended.
		 */
		const goFree = (): boolean => {
			const carrier = elsewhere;
			const hoverEnd = endHover;
			if (finished || !dragStarted || carrier === null || hoverEnd === null) return false;
			finished = true;
			free = true;
			elsewhere = null;
			endHover = null;
			const floatEnd = endFloat;
			endFloat = null;
			detach();
			setPanelDrag(EMPTY_PANEL_DRAG);
			setPanelDragSession(null);
			carrier.showLabel();
			const root = ownerDocument.documentElement;
			const { pointerId } = panelDragSession;
			try {
				root.setPointerCapture(pointerId);
			} catch {
				// The pointer is gone; the window still hears its release.
			}
			carryPointerDrag(
				() => carrier,
				pointerId,
				ownerDocument,
				(dropped) => {
					if (root.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
					floatEnd?.();
					hoverEnd(dropped);
				},
			);
			return true;
		};
		/** How a release ends the drag: nothing lands, a drop lands, or a move stays on screen until its authority answers. */
		const submitDrop = (): 'dropped' | 'held' | 'none' => {
			if (dragStarted && floats && readActiveTabId() === panelDragSession.tabId) {
				floatDraggedPanel(panelDragSession.panelId, panelDragSession.tabId);
				return 'dropped';
			}
			if (dragStarted && elsewhere?.accepts === true) {
				const target = elsewhere;
				elsewhere = null;
				target.drop();
				const { completion } = panelDragSession.landing;
				if (panelDragSession.elsewhere?.aloneInWindow !== true || completion === null) {
					return 'dropped';
				}
				// The window the Panel alone filled stays aside until the move closes it, or comes
				// back where it does not apply.
				const { panelId, sourceRevision } = panelDragSession;
				setPanelDrag({
					draggingPanelId: panelId,
					dropTarget: null,
					emptiesWindow: true,
					ghost: null,
					previewRoot,
					sourceRevision,
				});
				const comeBack = () => {
					releasePanelDragHold(sourceRevision);
				};
				void completion.then((result) => {
					if (result.kind !== 'completed') comeBack();
				}, comeBack);
				return 'held';
			}
			if (
				!dragStarted ||
				dropTarget === null ||
				// The preview of a Panel already at its target is the layout it started from.
				previewRoot === panelDragSession.sourceRoot ||
				readActiveTabId() !== panelDragSession.tabId
			) {
				return 'none';
			}
			const execution = movePanel(
				panelDragSession.panelId,
				dropTarget.panelId,
				dropTarget.direction,
			);
			const { panelId, sourceRevision } = panelDragSession;
			setPanelDrag({
				draggingPanelId: panelId,
				dropTarget: null,
				emptiesWindow: false,
				ghost: null,
				previewRoot,
				sourceRevision,
			});
			void execution.completion.then((result) => {
				// A committed move ends the hold when the layer it replaces is gone.
				if (result.kind !== 'completed') {
					releasePanelDragHold(sourceRevision);
				}
			});
			return 'held';
		};
		const finishDrag = (commit: boolean) => {
			if (finished) {
				return;
			}
			finished = true;
			const outcome = commit ? submitDrop() : 'none';
			if (outcome !== 'held') {
				setPanelDrag(EMPTY_PANEL_DRAG);
			}
			elsewhere?.cancel();
			elsewhere = null;
			endFloat?.();
			endFloat = null;
			// A drag that moved nothing shows again the Tabs and Workspace its rests left.
			endHover?.(outcome !== 'none');
			endHover = null;
			detach();
			setPanelDragSession(null);
		};
		/**
		 * Lets go of a drag once a rest showed another Tab of this layout: a running one goes on by
		 * itself, any other ends. Returns whether this layout let go of it.
		 */
		const releaseHidden = (): boolean => {
			if (readActiveTabId() === panelDragSession.tabId) return false;
			if (!goFree()) finishDrag(false);
			return true;
		};
		const handlePointerMove = (event: PointerEvent) => {
			if (event.pointerId !== panelDragSession.pointerId || releaseHidden()) {
				return;
			}
			if (
				!dragStarted &&
				Math.hypot(
					event.clientX - panelDragSession.startX,
					event.clientY - panelDragSession.startY,
				) < 4
			) {
				return;
			}
			dragStarted = true;
			if (endFloat === null && float !== null) endFloat = float.begin();
			if (endHover === null && panelDragSession.hover !== null) {
				endHover = panelDragSession.hover.begin(ownerDocument);
			}
			if (mountSnapshot === null) {
				const snapshot = createPanelDragSnapshot(panelDragSession.sourceElement);
				if (snapshot === null) {
					finishDrag(false);
					return;
				}
				mountSnapshot = snapshot.mount;
			}
			const hitElement = ownerDocument.elementFromPoint(event.clientX, event.clientY);
			altHeld = event.altKey;
			overFloat = (hitElement?.closest('[data-slot="workbench-float-drop"]') ?? null) !== null;
			updateFloat();
			followElsewhere(event);
			// The drag rested over another Tab here, which shows it now.
			if (releaseHidden()) {
				return;
			}
			const panelElement = floats ? null : hitElement?.closest('[data-slot="workbench-panel"]');
			const panelId =
				panelElement instanceof HTMLElement ? panelElement.dataset['panelId'] : undefined;
			const isWorkspaceTarget =
				panelElement?.closest('[data-slot="workbench-panel-workspace"]') ===
				panelDragSession.workspaceElement;
			const isCurrentPlaceholder =
				panelElement instanceof HTMLElement &&
				panelId === panelDragSession.panelId &&
				panelElement.dataset['dropPlaceholder'] === 'true' &&
				dropTarget !== null;
			if (!isCurrentPlaceholder) {
				let direction: PanelSplitDirection | null = null;
				if (
					panelElement instanceof HTMLElement &&
					isWorkspaceTarget &&
					panelId !== undefined &&
					panelId !== panelDragSession.panelId
				) {
					const point = { x: event.clientX, y: event.clientY };
					// The Panel's own drop target joins the Panel over its title bar and middle.
					direction =
						panelDragSession.edges === 'quarters'
							? getPanelBodyDropDirection(panelElement, point)
							: getPanelDropDirection(panelElement.getBoundingClientRect(), point);
				}
				dropTarget = direction === null || panelId === undefined ? null : { direction, panelId };
			}
			previewRoot = projectPanelDrag(
				panelDragSession.sourceRoot,
				panelDragSession.panelId,
				dropTarget === null
					? null
					: {
							direction: dropTarget.direction,
							targetPanelId: dropTarget.panelId,
						},
			);
			setPanelDrag({
				draggingPanelId: panelDragSession.panelId,
				// The preview of a Panel already at its target is the layout it started from.
				dropTarget: previewRoot === panelDragSession.sourceRoot ? null : dropTarget,
				emptiesWindow: panelDragSession.elsewhere?.aloneInWindow === true,
				ghost: {
					blockStart: event.clientY - panelDragSession.grabOffsetY,
					height: panelDragSession.previewHeight,
					inlineStart: event.clientX - panelDragSession.grabOffsetX,
					mountSnapshot,
					scale: panelDragSession.previewScale,
					sourceHeight: panelDragSession.sourceHeight,
					sourceWidth: panelDragSession.sourceWidth,
					width: panelDragSession.previewWidth,
				},
				previewRoot,
				sourceRevision: panelDragSession.sourceRevision,
			});
			event.preventDefault();
		};
		const handlePointerUp = (event: PointerEvent) => {
			if (event.pointerId === panelDragSession.pointerId) {
				altHeld = event.altKey;
				updateFloat();
				finishDrag(true);
			}
		};
		// Every key belongs to a drag once it moves: Escape puts the Panel back, Alt floats it.
		const handleKey = (event: KeyboardEvent) => {
			if (!dragStarted) return;
			event.preventDefault();
			event.stopPropagation();
			if (event.type === 'keydown' && event.key === 'Escape') {
				finishDrag(false);
				return;
			}
			altHeld = event.altKey;
			updateFloat();
			elsewhere?.hold(event);
		};
		const handlePointerCancel = (event: PointerEvent) => {
			if (event.pointerId === panelDragSession.pointerId) {
				finishDrag(false);
			}
		};
		const handleLostPointerCapture = () => {
			finishDrag(false);
		};
		ownerDocument.addEventListener('pointermove', handlePointerMove, { passive: false });
		ownerDocument.addEventListener('pointerup', handlePointerUp);
		view?.addEventListener('keydown', handleKey, true);
		view?.addEventListener('keyup', handleKey, true);
		ownerDocument.addEventListener('pointercancel', handlePointerCancel);
		panelDragSession.captureElement.addEventListener(
			'lostpointercapture',
			handleLostPointerCapture,
		);
		return () => {
			// A layout that is gone, or shows another Tab, lets a running drag go on by itself.
			if (
				!finished &&
				(!panelDragSession.workspaceElement.isConnected ||
					readActiveTabId() !== panelDragSession.tabId) &&
				goFree()
			) {
				return;
			}
			detach();
			if (finished) return;
			elsewhere?.cancel();
			elsewhere = null;
			endFloat?.();
			endFloat = null;
			endHover?.(false);
			endHover = null;
		};
	}, [
		authority,
		floatDraggedPanel,
		movePanel,
		panelDragSession,
		readActiveTabId,
		releasePanelDragHold,
	]);
	let panelVisualSelectionLabel: string | undefined;
	if (panelVisualSelection?.mode === 'focus') {
		panelVisualSelectionLabel = messages.visualSelectionFocusLabel;
	} else if (panelVisualSelection?.mode === 'swap') {
		panelVisualSelectionLabel = messages.visualSelectionSwapLabel;
	}

	return {
		actionRuntime,
		actionScope: panelActions.scope,
		admitTerminalBellEffect,
		activateChildTerminal: (
			panelId,
			childPresentationId,
			source: ActionInvocationSource = 'programmatic',
		) => {
			executePanelAction(
				PANEL_ACTION_IDS.activateChildTerminal,
				{ childPresentationId, panelId } satisfies PanelChildTerminalInput,
				source,
			);
		},
		activeTab,
		onTerminalEdit,
		terminalFileLinks,
		terminalNotifications,
		childTerminalCreation,
		childTerminalDrawerStart,
		resizeChildTerminalDrawer,
		// A Panel runs where its main terminal runs.
		panelMachineMenu: (panelId) => {
			const panel = activeTab === null ? null : findPanel(activeTab.root, panelId);
			const main = panel === null ? null : panelMainTerminal(panel);
			return main === null || activeTab === null
				? undefined
				: machineMenu?.({
						kind: 'terminal',
						main: true,
						panelId,
						presentationId: main.primaryPresentation.presentationId,
						tabId: activeTab.tabId,
						terminalContextId,
					});
		},
		cancelPanelVisualSelection,
		cancelClose: () => pendingConfirmationRef.current?.(false),
		canCloseChildTerminal: authority.childTerminalActions === true,
		requestTerminalFocus: () => {
			requestTerminalFocus();
		},
		closeChildTerminal: (panelId, presentationId) => {
			if (activeTab === null) return;
			// The button leaves with its child, so the keyboard goes back to the terminal first; a
			// question that asks returns it there when it closes.
			requestTerminalFocus();
			closeChildTerminal({
				main: false,
				panelId,
				presentationId,
				tabId: activeTab.tabId,
				terminalContextId,
			});
		},
		canCloseContent: authority.areaCommands === true,
		unsavedContents,
		closeContent: (panelId, contentId) => {
			if (activeTab === null) return;
			// A tab's button leaves with its content, so the keyboard goes back to the Panel first.
			requestTerminalFocus();
			reportActionOutcome('button', () =>
				actionRuntime.execute(
					WORKBENCH_ACTION_IDS.closeContentTarget,
					{ contentId, panelId, tabId: activeTab.tabId, terminalContextId },
					{ scope: panelActions.scope, source: 'button' },
				),
			);
		},
		contentMoveGroups:
			authority.changeAreas === undefined || contentMoves === undefined
				? undefined
				: (panelId, contentId, source) => {
						const panel = activeTab === null ? null : findPanel(activeTab.root, panelId);
						const scene = contentMoves.scene(terminalContextId);
						if (activeTab === null || panel === null || scene === null) return [];
						return buildWorkbenchContentMoveGroups({
							maximized: activeTab.maximizedPanelId === panelId,
							messages: messages.contentMoveRows,
							move: (destination) => {
								reportActionOutcome(source, () =>
									actionRuntime.execute(
										WORKBENCH_ACTION_IDS.moveContent,
										{ contentId, destination, panelId, tabId: activeTab.tabId, terminalContextId },
										{ scope: panelActions.scope, source },
									),
								);
							},
							panel,
							scene,
							tab: activeTab,
						});
					},
		contentMoveTarget: openedMove?.terminalContextId === terminalContextId ? openedMove : null,
		contentDrags:
			authority.changeAreas === undefined || contentMoves === undefined
				? undefined
				: {
						float: contentMoves.float,
						press: (event, panelId, contentId, label) => {
							let endDrag: (() => void) | null = null;
							let endHover: ((dropped: boolean) => void) | null = null;
							const { ownerDocument } = event.currentTarget;
							startPointerDrag(
								event.nativeEvent,
								event.currentTarget,
								() => {
									const tab = activeTab;
									const panel = tab === null ? null : findPanel(tab.root, panelId);
									if (
										tab === null ||
										panel === null ||
										!panel.contents.some((each) => panelContentId(each) === contentId)
									) {
										return null;
									}
									const sole = panel.contents.length === 1;
									const aloneInTab = sole && panelCount === 1;
									endDrag = contentMoves.float.begin();
									endHover = contentMoves.hover.begin(ownerDocument);
									return WORKBENCH_CONTENT_DRAG.carry(
										{
											aloneInTab,
											aloneInWindow: floating && aloneInTab && state.tabs.length === 1,
											contentId,
											move: (destination) => {
												reportActionOutcome('pointer', () =>
													actionRuntime.execute(
														WORKBENCH_ACTION_IDS.moveContent,
														{
															contentId,
															destination,
															panelId,
															tabId: tab.tabId,
															terminalContextId,
														},
														// The Workbench's scope outlives this Area, which a rest over
														// another Workspace hides.
														{ scope: parentActionScope, source: 'pointer' },
													),
												);
											},
											panelId,
											sole,
											tabId: tab.tabId,
											terminalContextId,
										},
										label,
									);
								},
								(dropped) => {
									endDrag?.();
									endHover?.(dropped);
								},
							);
						},
						movePanel: (panelId, targetPanelId, direction) => {
							movePanel(panelId, targetPanelId, direction);
						},
						terminalContextId,
					},
		closeContentMoveMenu: () => moveMenu?.close(),
		createContentTerminal:
			authority.areaCommands === true
				? (panelId, source) => {
						if (activeTab === null) return;
						reportActionOutcome(source, () =>
							actionRuntime.execute(
								WORKBENCH_ACTION_IDS.createContentTerminal,
								{ panelId, tabId: activeTab.tabId, terminalContextId },
								{ scope: panelActions.scope, source },
							),
						);
					}
				: undefined,
		floatPanel:
			authority.changeAreas === undefined
				? undefined
				: {
						floating: () => floating && state.tabs.length === 1 && panelCount === 1,
						run: (panelId, source) => {
							if (activeTab === null) return;
							reportActionOutcome(source, () =>
								actionRuntime.execute(
									WORKBENCH_ACTION_IDS.floatPanel,
									{ panelId, tabId: activeTab.tabId, terminalContextId },
									{ scope: panelActions.scope, source },
								),
							);
						},
					},
		renamePanel: (panelId, source: ActionInvocationSource = 'programmatic') => {
			const tabId = store.getActiveTabId();
			if (tabId === null) return;
			reportActionOutcome(source, () =>
				actionRuntime.execute(
					WORKBENCH_ACTION_IDS.renamePanel,
					{ kind: 'open', panelId, tabId, terminalContextId },
					{ scope: panelActions.scope, source },
				),
			);
		},
		confirmClose: () => {
			pendingConfirmationRef.current?.(true);
		},
		restoreHeldTerminal:
			heldRestores === undefined
				? undefined
				: async (presentationId, directory) => {
						const outcome = await heldRestores.restore(presentationId, directory);
						let gone: boolean;
						if (outcome.kind === 'created') gone = false;
						else if (outcome.kind === 'directory-unavailable' && directory === 'saved') gone = true;
						else return;
						setHeldFoldersGone((current) => {
							if (current.has(presentationId) === gone) return current;
							const next = new Set(current);
							if (gone) next.add(presentationId);
							else next.delete(presentationId);
							return next;
						});
					},
		heldFolderGone:
			heldRestores === undefined
				? undefined
				: (presentationId) => heldFoldersGone.has(presentationId),
		createTerminalTab: (source: ActionInvocationSource = 'programmatic') => {
			reportActionOutcome(
				source,
				() =>
					actionRuntime.execute(
						WORKBENCH_ACTION_IDS.createTerminal,
						{ groupId: null },
						{ scope: panelActions.scope, source },
					),
				workbenchActionNotAppliedDescriptor(WORKBENCH_ACTION_IDS.createTerminal),
			);
		},
		attachFileContent,
		focusFileContent,
		revealFileContent,
		displayedRoot,
		focusPanel: (panelId, source: ActionInvocationSource = 'programmatic') => {
			executePanelAction(PANEL_ACTION_IDS.focus, { panelId } satisfies PanelTargetInput, source);
		},
		handlePanelVisualSelectionKeyDown,
		handlePanelVisualSelectionPointerDown,
		machineMarks,
		maximizedPanelId: activeTab?.maximizedPanelId ?? null,
		messages,
		panelCount,
		panelDrag,
		panelVisualSelection,
		panelVisualSelectionLabel,
		pendingClose,
		presentationAgentStatuses,
		releasePanelDragHold,
		requestClose: (panelId, source: ActionInvocationSource = 'programmatic') => {
			const tabId = store.getActiveTabId();
			if (tabId === null) {
				return;
			}
			executePanelAction(
				PANEL_ACTION_IDS.close,
				{ panelId, tabId } satisfies PanelCloseInput,
				source,
			);
		},
		sharedSplitResize,
		showContent: (panelId, contentId, source: ActionInvocationSource = 'programmatic') => {
			executePanelAction(
				PANEL_ACTION_IDS.showContent,
				{ contentId, panelId } satisfies PanelContentInput,
				source,
			);
		},
		showPrimaryTerminal: (panelId, source: ActionInvocationSource = 'programmatic') => {
			executePanelAction(
				PANEL_ACTION_IDS.showPrimaryTerminal,
				{ panelId } satisfies PanelTargetInput,
				source,
			);
		},
		shortcutLabelForAction,
		splitPanel: (panelId, direction, source: ActionInvocationSource = 'programmatic') => {
			const execution = executePanelAction(
				PANEL_ACTION_IDS.split,
				{ direction, panelId } satisfies PanelSplitInput,
				source,
			);
			const result = execution.getSnapshot().result;
			return result?.kind === 'completed' && typeof result.value === 'string' ? result.value : null;
		},
		startPanelDrag,
		state,
		terminalMenuEntries: (panelId, presentationId) => {
			if (activeTab === null) return [];
			const panel = findPanel(activeTab.root, panelId);
			if (panel === null) return [];
			const primary = panelTerminalContents(panel).some(
				(content) => content.primaryPresentation.presentationId === presentationId,
			);
			const terminal = panelTerminalPresentations(panel).find(
				(candidate) => candidate.presentationId === presentationId,
			);
			if (terminal === undefined) return [];
			return terminalMenuEntries({
				panelId,
				presentationId,
				primary,
				tabId: activeTab.tabId,
				terminalContextId,
				title: getTerminalDisplayTitle(terminal),
			});
		},
		terminalPathDrops,
		terminalSelections,
		togglePanelMaximization: (panelId, source: ActionInvocationSource = 'programmatic') => {
			executePanelAction(
				PANEL_ACTION_IDS.toggleMaximization,
				{ panelId } satisfies PanelTargetInput,
				source,
			);
		},
		workspaceReference,
	};
}
