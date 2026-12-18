import { useMemoizedFn } from '@orchbee/foundation/react';
import { type IntlShape, useOrchbeeIntl } from '@orchbee/i18n';
import type { TabStatusAdornment, TabStatusAdornmentKind } from '@orchbee/tab-strip';
import * as React from 'react';

import { AgentProviderIcon } from '../../agent-provider-icon';
import { AgentStateGlyph } from '../../agent-state-glyph';
import {
	collectPanelLeaves,
	getDisplayedTerminal,
	panelTerminalPresentations,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchAgentStarts } from '../model/WorkbenchAgentStarts';
import type {
	WorkbenchProjectWorkspaceRuntime,
	WorkbenchTerminalContext,
} from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchHiddenDockedAreas } from '../model/WorkbenchHiddenDockedAreas';
import {
	collectWorkbenchPanelIds,
	mostUrgentWorkbenchAgentState,
	projectWorkbenchAgentOverview,
	type WorkbenchAgentNavigationInput,
} from '../model/project-workbench-agent-overview';
import {
	buildWorkbenchAgentOverviewViews,
	NO_WORKBENCH_AGENT_ROW_FOLDS,
	reconcileWorkbenchAgentRowFolds,
	toggleWorkbenchMainAgentRowFold,
	toggleWorkbenchWorkspaceAgentFold,
} from '../model/workbench-agent-overview-views';
import type {
	WorkbenchAgentConfirmation,
	WorkbenchAgentConfirmations,
} from '../types/workbench-agent-confirmations';
import type { WorkbenchAgentNotificationObserver } from '../types/workbench-agent-notification';
import type {
	WorkbenchAgentNames,
	WorkbenchAgentNameSource,
	WorkbenchAgentObservation,
	WorkbenchAgentSnapshot,
	WorkbenchAgentState,
	WorkbenchAgentSource,
} from '../types/workbench-agent-observation';
import type {
	WorkbenchAgentConfirmationOfferView,
	WorkbenchWorkspaceAgentOverviewView,
	WorkbenchWorkspaceAgentRowView,
} from '../types/workbench-agent-overview';
import {
	formatWorkbenchAgentGroupName,
	formatWorkbenchAgentName,
} from '../utils/workbench-agent-names';
import {
	formatWorkbenchAgentStatus,
	type WorkbenchAgentStatusView,
} from '../utils/formatWorkbenchAgentStatus';
import type { WorkbenchConversationAgent } from '../types/workbench-agent-conversations';
import { focusedPresentationId } from '../utils/panel-presentations';
import { resolveWorkbenchAgentDisplayState } from '../utils/resolveWorkbenchAgentDisplayState';
import { subscribeToNothing } from '../utils/subscribeToNothing';
import { workbenchConversationProvider } from '../utils/workbenchConversationProvider';
import { workbenchStartingAgent } from '../utils/workbench-starting-agent';
import { useAgentSnapshot } from './useAgentSnapshot';
import { useWorkbenchAgentNotifications } from './useWorkbenchAgentNotifications';
import { useWorkbenchAgentPaintWitness } from './useWorkbenchAgentPaintWitness';

interface UseWorkbenchAgentPresentationOptions {
	/** How the Server answers Agent confirmations; absent where it answers none. */
	readonly confirmations?: WorkbenchAgentConfirmations | undefined;
	/** How this window shows each Workspace's floating window, whose terminals show while it is large. */
	readonly floatingWindows: WorkbenchFloatingWindows;
	/** The docked Areas this window keeps out of view, whose terminals the person does not see. */
	readonly hiddenDockedAreas: WorkbenchHiddenDockedAreas;
	/** The names the Server reports for Agents, which an Agent row's title comes from first. */
	readonly nameSource?: WorkbenchAgentNameSource | undefined;
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	readonly notificationObserver: WorkbenchAgentNotificationObserver | undefined;
	/** The label a notification names its Session by, read as it is raised; null names none. */
	readonly notificationSession: () => string | null;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly root: React.RefObject<HTMLElement | null>;
	readonly source: WorkbenchAgentSource | undefined;
	/**
	 * The starts of new conversations' Agents, whose Tabs show the Agent a draft starts until the
	 * Session reports it; absent where the Session holds no drafts.
	 */
	readonly starts?: Pick<WorkbenchAgentStarts, 'agentOf' | 'getSnapshot' | 'subscribe'> | undefined;
	/** The active Workspace's context, whose Tabs carry Agent marks; null while none is open. */
	readonly terminalContext: WorkbenchTerminalContext | null;
}

interface WorkbenchAgentPresentationView {
	/**
	 * The offer the status notice shows: the focused Panel's Agent first, then another Agent the
	 * active Tab shows, as the TUI picks its key's subject.
	 */
	readonly confirmationOffer: WorkbenchAgentConfirmationOfferView | null;
	/** Each Agent's Sidebar row by Presentation ID, whose menu the bottom bar's item opens. */
	readonly agentRows: ReadonlyMap<string, WorkbenchWorkspaceAgentRowView>;
	/** Each reported Agent's status view by Presentation ID; a Panel header draws its displayed terminal's. */
	readonly presentationAgentStatuses: ReadonlyMap<string, WorkbenchAgentStatusView>;
	/** The Agents whose conversations their Panels can show, by Presentation ID. */
	readonly presentationConversationAgents: ReadonlyMap<string, WorkbenchConversationAgent>;
	/** Folds or unfolds one main Agent row's sub-Agent rows, by its Panel. */
	readonly toggleMainAgentRow: (panelId: string) => void;
	readonly tabIdentityIcons: ReadonlyMap<string, React.ReactNode>;
	readonly tabStatusAdornments: ReadonlyMap<string, Readonly<TabStatusAdornment>>;
	/** Folds or unfolds one Workspace's Agent rows. */
	readonly toggleWorkspaceAgents: (workspaceId: string) => void;
	readonly workspaceAgentOverviews: readonly WorkbenchWorkspaceAgentOverviewView[];
}

const NO_PANEL_TABS: readonly [] = [];
const NO_AGENT_NAMES: ReadonlyMap<string, WorkbenchAgentNames> = new Map();
const NO_CONFIRMATIONS: ReadonlyMap<string, WorkbenchAgentConfirmation> = new Map();
const NO_AGENT_OVERVIEW_VIEWS: {
	readonly rowsByPresentation: ReadonlyMap<string, WorkbenchWorkspaceAgentRowView>;
	readonly workspaces: readonly WorkbenchWorkspaceAgentOverviewView[];
} = { rowsByPresentation: new Map(), workspaces: [] };

/**
 * The Agent states as the Clients show them: the Server's completion turns an idle Agent that
 * awaits input into a finished one, and a finished one the person acknowledged into an idle one.
 * Provider status stays in the observation, which notifications read.
 */
function displayedAgentStates(observation: WorkbenchAgentSnapshot): WorkbenchAgentSnapshot {
	const presentations = new Map<string, WorkbenchAgentObservation>();
	let changed = false;
	for (const [id, current] of observation.presentations) {
		const state = resolveWorkbenchAgentDisplayState(current);
		changed ||= state !== current.state;
		presentations.set(id, state === current.state ? current : { ...current, state });
	}
	return changed ? { ...observation, presentations } : observation;
}

const TAB_ADORNMENT_KINDS: Readonly<Record<WorkbenchAgentState, TabStatusAdornmentKind>> = {
	blocked: 'attention',
	done: 'success',
	error: 'error',
	idle: 'idle',
	opening: 'active',
	unknown: 'idle',
	working: 'active',
};

/** One Tab's Agent mark and the facts it is drawn from. */
interface TabAgentPresentation {
	readonly agents: readonly string[];
	readonly gradientPrefix: string;
	readonly identityIcon: React.ReactNode;
	/** The most urgent state the Session reports; null for the Agent a draft starts, which has none. */
	readonly state: WorkbenchAgentState | null;
	readonly statusAdornment: Readonly<TabStatusAdornment> | null;
}

interface TabAgentPresentations {
	readonly byTab: ReadonlyMap<string, TabAgentPresentation>;
	readonly identityIcons: ReadonlyMap<string, React.ReactNode>;
	/** The messages the marks are written in; another locale draws every mark again. */
	readonly intl: IntlShape | null;
	readonly statusAdornments: ReadonlyMap<string, Readonly<TabStatusAdornment>>;
}

const NO_TAB_AGENT_PRESENTATIONS: TabAgentPresentations = {
	byTab: new Map(),
	identityIcons: new Map(),
	intl: null,
	statusAdornments: new Map(),
};

function sameStrings(left: readonly string[], right: readonly string[]): boolean {
	return left.length === right.length && left.every((value, index) => value === right[index]);
}

/** Whether both list the same Tabs, in the same order, with the same mark objects. */
function sameTabAgentPresentations(
	left: ReadonlyMap<string, TabAgentPresentation>,
	right: ReadonlyMap<string, TabAgentPresentation>,
): boolean {
	const rightEntries = [...right];
	return (
		left.size === right.size &&
		[...left].every(
			([tabId, presentation], index) =>
				rightEntries[index]?.[0] === tabId && rightEntries[index]?.[1] === presentation,
		)
	);
}

export function useWorkbenchAgentPresentation({
	confirmations,
	floatingWindows,
	hiddenDockedAreas,
	nameSource,
	navigateAgent,
	notificationObserver,
	notificationSession,
	projectWorkspaceRuntime,
	root,
	source,
	starts,
	terminalContext,
}: UseWorkbenchAgentPresentationOptions): WorkbenchAgentPresentationView {
	const agentIconGradientPrefix = React.useId().replaceAll(':', '');
	const intl = useOrchbeeIntl();
	const painted = useWorkbenchAgentNotifications({
		intl,
		navigateAgent,
		observer: notificationObserver,
		projectWorkspaceRuntime,
		session: notificationSession,
		source,
	});
	const observed = useAgentSnapshot(source);
	useWorkbenchAgentPaintWitness(
		observed,
		projectWorkspaceRuntime,
		floatingWindows,
		hiddenDockedAreas,
		root,
		painted,
	);
	const snapshot = React.useMemo(() => displayedAgentStates(observed), [observed]);
	const readAgentNames = () => nameSource?.getSnapshot() ?? NO_AGENT_NAMES;
	const agentNames = React.useSyncExternalStore(
		nameSource?.subscribe ?? subscribeToNothing,
		readAgentNames,
		readAgentNames,
	);
	const readConfirmations = (): ReadonlyMap<string, WorkbenchAgentConfirmation> =>
		confirmations?.getSnapshot() ?? NO_CONFIRMATIONS;
	const confirmationRows = React.useSyncExternalStore(
		confirmations?.subscribe ?? subscribeToNothing,
		readConfirmations,
		readConfirmations,
	);
	const panelWorkspaceStore = terminalContext?.panelWorkspaceStore;
	const readPanelTabs = () => panelWorkspaceStore?.getSnapshot().tabs ?? NO_PANEL_TABS;
	const panelTabs = React.useSyncExternalStore(
		panelWorkspaceStore?.subscribe ?? subscribeToNothing,
		readPanelTabs,
		readPanelTabs,
	);
	const tabModel = terminalContext?.tabModel;
	const readActiveTabId = () => tabModel?.getSnapshot().activeTabId ?? null;
	const activeTabId = React.useSyncExternalStore(
		tabModel?.subscribe ?? subscribeToNothing,
		readActiveTabId,
		readActiveTabId,
	);
	// The open Workspace's current Agent, if the terminal is one.
	const currentPresentationId = focusedPresentationId(panelTabs, activeTabId);
	const confirmationOffer = React.useMemo((): WorkbenchAgentConfirmationOfferView | null => {
		const active = panelTabs.find((tab) => tab.tabId === activeTabId);
		if (active === undefined) return null;
		const shown = collectPanelLeaves(active.root).flatMap((panel) => {
			const terminal = getDisplayedTerminal(panel);
			return terminal === null ? [] : [terminal.presentationId];
		});
		const focused = shown.filter((presentationId) => presentationId === currentPresentationId);
		for (const presentationId of [...focused, ...shown]) {
			const confirmation = confirmationRows.get(presentationId);
			if (confirmation?.offer === true) {
				return {
					agentLabel: formatWorkbenchAgentName(intl, confirmation.agent),
					presentationId,
				};
			}
		}
		return null;
	}, [activeTabId, confirmationRows, currentPresentationId, intl, panelTabs]);
	const terminalLayoutRevision = React.useSyncExternalStore(
		projectWorkspaceRuntime.subscribeTerminalTopology,
		projectWorkspaceRuntime.getTerminalLayoutRevision,
		projectWorkspaceRuntime.getTerminalLayoutRevision,
	);
	// As in the TUI, a Workspace shows its Agents from its first Agent on until this Client folds
	// them, and a main Agent row starts folded. The folds are this Client's own and follow the
	// Workspaces and Panels they name, through a hidden sidebar and Agents that come and go.
	const [storedFolds, setFolds] = React.useState(NO_WORKBENCH_AGENT_ROW_FOLDS);
	const toggleMainAgentRow = useMemoizedFn((panelId: string): void => {
		setFolds((current) => toggleWorkbenchMainAgentRowFold(current, panelId));
	});
	const readStarts = () => starts?.getSnapshot() ?? 0;
	const startsVersion = React.useSyncExternalStore(
		starts?.subscribe ?? subscribeToNothing,
		readStarts,
		readStarts,
	);
	// The Tab strip skips a Tab whose mark objects keep their identity, so a Tab whose Agent facts
	// did not change keeps the objects of the last result. A result from a render React discards
	// is still right for its facts, so it may be reused as well.
	const lastTabPresentation = React.useRef(NO_TAB_AGENT_PRESENTATIONS);
	const tabPresentation = React.useMemo(() => {
		const previous = lastTabPresentation.current;
		// Starts that changed after this render read them are drawn by the render React makes for
		// them, so marks never mix two moments of the starts.
		if (starts !== undefined && starts.getSnapshot() !== startsVersion) return previous;
		const reusable = previous.intl === intl ? previous.byTab : NO_TAB_AGENT_PRESENTATIONS.byTab;
		const byTab = new Map<string, TabAgentPresentation>();
		for (const tab of panelTabs) {
			const presentations = collectPanelLeaves(tab.root).flatMap((panel) =>
				panelTerminalPresentations(panel),
			);
			const observations = presentations.flatMap(({ presentationId }) => {
				const observation = snapshot.presentations.get(presentationId);
				return observation === undefined ? [] : [observation];
			});
			const state = mostUrgentWorkbenchAgentState(
				observations.map((observation) => observation.state),
			);
			// Until the Session reports an Agent in the Tab, a new conversation's draft there, and the
			// Agent that starts from it, show that Agent, which has no state yet.
			const agents = [
				...new Set(
					state === null
						? presentations.flatMap((presentation) => {
								const agent = workbenchStartingAgent(presentation, starts);
								return agent === null ? [] : [agent];
							})
						: observations.map((observation) => observation.agent),
				),
			];
			if (agents.length === 0) continue;
			const gradientPrefix = `${agentIconGradientPrefix}-${byTab.size}`;
			const prior = reusable.get(tab.tabId);
			if (
				prior !== undefined &&
				prior.state === state &&
				prior.gradientPrefix === gradientPrefix &&
				sameStrings(prior.agents, agents)
			) {
				byTab.set(tab.tabId, prior);
				continue;
			}
			const identityIcon = React.createElement(AgentProviderIcon, { agents, gradientPrefix });
			let statusAdornment: Readonly<TabStatusAdornment> | null = null;
			if (state !== null) {
				const status = formatWorkbenchAgentStatus(intl, state);
				statusAdornment = {
					accessibleLabel: `${formatWorkbenchAgentGroupName(intl, agents)}: ${status.status}`,
					mark: React.createElement(AgentStateGlyph, { status }),
					icon: identityIcon,
					kind: TAB_ADORNMENT_KINDS[state],
				};
			}
			byTab.set(tab.tabId, { agents, gradientPrefix, identityIcon, state, statusAdornment });
		}
		const next: TabAgentPresentations =
			previous.intl === intl && sameTabAgentPresentations(previous.byTab, byTab)
				? previous
				: {
						byTab,
						identityIcons: new Map(
							[...byTab].map(([tabId, presentation]) => [tabId, presentation.identityIcon]),
						),
						intl,
						statusAdornments: new Map(
							[...byTab].flatMap(([tabId, { statusAdornment }]) =>
								statusAdornment === null ? [] : [[tabId, statusAdornment] as const],
							),
						),
					};
		lastTabPresentation.current = next;
		return next;
	}, [agentIconGradientPrefix, intl, panelTabs, snapshot, starts, startsVersion]);
	const presentationAgentStatuses = React.useMemo(() => {
		const statuses = new Map<string, WorkbenchAgentStatusView>();
		for (const [presentationId, observation] of snapshot.presentations) {
			statuses.set(presentationId, formatWorkbenchAgentStatus(intl, observation.state));
		}
		return statuses;
	}, [intl, snapshot]);
	const presentationConversationAgents = React.useMemo(() => {
		const agents = new Map<string, WorkbenchConversationAgent>();
		for (const [presentationId, observation] of snapshot.presentations) {
			const provider = workbenchConversationProvider(observation.agent);
			if (provider !== null) agents.set(presentationId, { provider, state: observation.state });
		}
		return agents;
	}, [snapshot]);
	const panelLayout = React.useMemo(() => {
		if (terminalLayoutRevision !== projectWorkspaceRuntime.getTerminalLayoutRevision()) return null;
		return {
			overview: projectWorkbenchAgentOverview(snapshot, projectWorkspaceRuntime),
			panelIds: collectWorkbenchPanelIds(projectWorkspaceRuntime),
			workspaceIds: new Set(projectWorkspaceRuntime.getSnapshot().workspaces.map(({ id }) => id)),
		};
	}, [projectWorkspaceRuntime, snapshot, terminalLayoutRevision]);
	// Folds that name a changed layout are reconciled while rendering, never after it.
	const folds = React.useMemo(
		() =>
			panelLayout === null
				? storedFolds
				: reconcileWorkbenchAgentRowFolds(
						storedFolds,
						panelLayout.panelIds,
						panelLayout.workspaceIds,
					),
		[panelLayout, storedFolds],
	);
	if (folds !== storedFolds) setFolds(folds);
	const overviewViews = React.useMemo(
		() =>
			// No Agents keeps one empty list, so the sidebar sees no change from a Tab switch.
			panelLayout === null || panelLayout.overview.length === 0
				? NO_AGENT_OVERVIEW_VIEWS
				: buildWorkbenchAgentOverviewViews({
						agentNames,
						confirmations: confirmationRows,
						currentPresentationId,
						folds,
						intl,
						overview: panelLayout.overview,
					}),
		[agentNames, confirmationRows, currentPresentationId, folds, intl, panelLayout],
	);
	// Only a Workspace with Agents folds, so one that has none yet shows its first Agent's row.
	const toggleWorkspaceAgents = useMemoizedFn((workspaceId: string): void => {
		if (!panelLayout?.overview.some((candidate) => candidate.workspaceId === workspaceId)) return;
		setFolds((current) => toggleWorkbenchWorkspaceAgentFold(current, workspaceId));
	});
	return React.useMemo(
		() => ({
			agentRows: overviewViews.rowsByPresentation,
			confirmationOffer,
			presentationAgentStatuses,
			presentationConversationAgents,
			tabIdentityIcons: tabPresentation.identityIcons,
			tabStatusAdornments: tabPresentation.statusAdornments,
			toggleMainAgentRow,
			toggleWorkspaceAgents,
			workspaceAgentOverviews: overviewViews.workspaces,
		}),
		[
			confirmationOffer,
			overviewViews,
			presentationAgentStatuses,
			presentationConversationAgents,
			tabPresentation,
			toggleMainAgentRow,
			toggleWorkspaceAgents,
		],
	);
}
