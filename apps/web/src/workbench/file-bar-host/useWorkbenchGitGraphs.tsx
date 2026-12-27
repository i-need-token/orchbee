import { useMemoizedFn } from '@orchbee/foundation/react';
import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileOverlayGitGraphView, FileOverlayRenderGitGraph } from '../../file-overlay';
import type { FileRecordStorage } from '../../file-session';
import type { GitGraphHost } from '../../git-graph';
import type { GitGraphAim } from '../../git-graph-actions';
import {
	useGitClientFocus,
	type SourceControlGitSessions,
	type SourceControlNotifications,
	type SourceControlUnsavedFiles,
	type SourceControlWorktrees,
} from '../../source-control';
import type { WorkbenchWorkspaceAgentOverviewView } from '../types/workbench-agent-overview';
import { writeOpenedRepository } from './git-graph-opened-storage';
import { gitGraphTabInput } from './gitGraphTabInput';
import { useAwayMachine } from './useAwayMachine';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import type { WorkbenchFileBarHostOptions } from './workbench-file-bar-host-contract';
import { WorkbenchGitGraphPlaces } from './WorkbenchGitGraphPlaces';
import {
	WorkbenchGitGraphs,
	type WorkbenchGitGraphPlace,
	type WorkbenchGitGraphRepository,
} from './WorkbenchGitGraphs';
import type { WorkbenchTabRepositories } from './WorkbenchTabRepositories';
import type { WorkbenchTabRepository } from './WorkbenchTabRepository';

interface UseWorkbenchGitGraphsOptions extends Pick<
	WorkbenchFileBarHostOptions,
	'actionRuntime' | 'layoutStorage' | 'openExternal' | 'otherMachines' | 'shortcutPlatform'
> {
	readonly fileOverlay: Pick<
		WorkbenchFileOverlayView,
		'changeGitGraph' | 'openFile' | 'peekWorkspace' | 'subscribeTabs'
	>;
	readonly gitSessions: SourceControlGitSessions;
	/** The machine that holds a Workspace's files, by its id. */
	readonly machineOf: (workspaceId: string) => string;
	readonly notifications: SourceControlNotifications;
	/** Where the device keeps what it remembers of Workspaces; absent where it keeps nothing. */
	readonly recordStorage: FileRecordStorage | undefined;
	/** Finds the session that shows a tab's repository; null until the File Bar's chunk has loaded. */
	readonly repositories: WorkbenchTabRepositories | null;
	readonly unsavedFiles: SourceControlUnsavedFiles;
	readonly view: Pick<
		WorkbenchFileBarHostOptions['view'],
		'actionScope' | 'activateWorkspace' | 'projectWorkspaceState' | 'reportActionOutcome'
	>;
	/** The active Workspace; null outside a Workspace. */
	readonly workspaceId: string | null;
	readonly worktrees: SourceControlWorktrees | null;
}

interface WorkbenchGitGraphsView {
	/** Has a repository's graph go to something once its tab is open. */
	readonly goTo: (place: WorkbenchGitGraphRepository, aim: GitGraphAim) => void;
	readonly renderGitGraph: FileOverlayRenderGitGraph | null;
	/** Takes which Agents work in the Workspaces. */
	readonly setAgents: (agents: readonly WorkbenchWorkspaceAgentOverviewView[]) => void;
}

interface TabGitGraphProps
	extends
		Pick<FileOverlayGitGraphView, 'onFocus'>,
		Pick<UseWorkbenchGitGraphsOptions, 'otherMachines'> {
	readonly graphs: WorkbenchGitGraphs;
	/** The machine that has the repository, by its id. */
	readonly machine: string;
	readonly place: WorkbenchGitGraphPlace;
	readonly repository: WorkbenchTabRepository;
}

/** A tab's graph, which follows its repository through whichever session shows it. */
function TabGitGraph({
	graphs,
	machine,
	onFocus,
	otherMachines,
	place,
	repository,
}: TabGitGraphProps): React.ReactNode {
	const chunk = React.useSyncExternalStore(graphs.subscribe, graphs.chunk);
	const graph = React.useSyncExternalStore(graphs.subscribe, () => graphs.of(place));
	const session = React.useSyncExternalStore(repository.subscribe, repository.session);
	const gone = React.useSyncExternalStore(repository.subscribe, () => repository.reader().gone);
	useGitClientFocus(session?.git ?? null);
	React.useEffect(() => graphs.load(), [graphs]);
	React.useEffect(() => graphs.open(place), [chunk, graphs, place]);
	const away = useAwayMachine(otherMachines, machine);
	React.useEffect(() => graph?.model.setAway(away), [away, graph]);
	// Nothing can be read while the machine is not connected; it all goes on once it is.
	const followed = away === null ? session : null;
	React.useEffect(
		() => (graph === null || followed === null ? undefined : graph.model.follow(followed)),
		[followed, graph],
	);
	return chunk === null || graph === null ? null : (
		<chunk.GitGraph gone={gone} graph={graph} onFocus={onFocus} />
	);
}

/**
 * The Git graphs of the window's tabs, each read through a session that shows its repository, on
 * whichever machine that is, and kept as it was left for as long as its tab is open.
 */
export function useWorkbenchGitGraphs({
	actionRuntime,
	fileOverlay,
	gitSessions,
	layoutStorage,
	machineOf,
	notifications,
	openExternal,
	otherMachines,
	recordStorage,
	repositories,
	shortcutPlatform,
	unsavedFiles,
	view,
	workspaceId,
	worktrees,
}: UseWorkbenchGitGraphsOptions): WorkbenchGitGraphsView {
	const intl = useOrchbeeIntl();
	const { changeGitGraph, openFile, peekWorkspace, subscribeTabs } = fileOverlay;
	const [places] = React.useState(() => new WorkbenchGitGraphPlaces(machineOf));
	const { workspaces } = view.projectWorkspaceState;
	React.useEffect(() => places.setWorkspaces(workspaces), [places, workspaces]);

	const open = useMemoizedFn(
		(
			{ tab, workspaceId: id }: WorkbenchGitGraphPlace,
			shown: Pick<Parameters<typeof openFile>[0], 'focus' | 'preview'> &
				(
					| { readonly change: Parameters<GitGraphHost['openChange']>[0] }
					| { readonly resource: Parameters<GitGraphHost['openFile']>[0] }
				),
		) => {
			view.reportActionOutcome('pointer', () =>
				openFile(
					{ ...shown, from: tab.id, workspaceId: id },
					{ scope: view.actionScope, source: 'pointer' },
				),
			);
		},
	);
	const copyText = useMemoizedFn(async (text: string): Promise<boolean> => {
		try {
			await navigator.clipboard.writeText(text);
			return true;
		} catch {
			return false;
		}
	});
	const readWorktrees = useMemoizedFn(() => worktrees);
	const showWorkspace = useMemoizedFn((id: string) => {
		view.activateWorkspace(id, 'other');
	});
	/**
	 * Has a graph's tab show another repository, which is then the one its Workspace showed last. The
	 * graph's switcher is there only while its files show several, so the tab's name says which it is.
	 */
	const showRepository = useMemoizedFn(
		(
			{ tab, workspaceId: id }: WorkbenchGitGraphPlace,
			repository: string,
			terminal: string | null,
		) => {
			writeOpenedRepository(
				recordStorage,
				{ machine: tab.machine ?? machineOf(id), workspaceId: id },
				repository,
			);
			changeGitGraph(id, tab.id, gitGraphTabInput(intl, repository, true), terminal ?? undefined);
		},
	);
	const hostOf = useMemoizedFn((place: WorkbenchGitGraphPlace): GitGraphHost => {
		const { repository, tab, workspaceId: id } = place;
		return {
			actionRuntime,
			actionScope: actionRuntime.createScope('git-graph', view.actionScope),
			copyText,
			gitSessions,
			notifications,
			openChange: (change, options) => open(place, { ...options, change }),
			openFile: (resource, options) => open(place, { ...options, resource }),
			openLink: openExternal ?? null,
			places: () =>
				places.of({ machine: tab.machine ?? machineOf(id), repository, workspaceId: id }),
			platform: shortcutPlatform,
			showRepository: (other, terminal) => showRepository(place, other, terminal),
			showWorkspace,
			subscribePlaces: places.subscribe,
			unsavedFiles,
			get worktrees() {
				return readWorktrees();
			},
		};
	});
	const readIntl = useMemoizedFn(() => intl);
	const readStorage = useMemoizedFn(() => layoutStorage);
	const tabStands = useMemoizedFn(
		(id: string, tabId: string) =>
			peekWorkspace(id)
				?.state.getState()
				.tabs.tabs.some((tab) => tab.id === tabId) === true,
	);
	const onLoadFailed = useMemoizedFn(() => {
		void notifications
			.notify({
				buttons: [intl.formatMessage(gitGraphMessages.retry)],
				message: intl.formatMessage(gitGraphMessages.loadFailed),
				severity: 'error',
			})
			.then((outcome) => {
				if (outcome.kind === 'chosen') graphs.load();
			});
	});
	const [graphs] = React.useState(
		(): WorkbenchGitGraphs =>
			new WorkbenchGitGraphs({
				hostOf,
				intl: readIntl,
				machineOf,
				onLoadFailed,
				storage: readStorage,
				tabStands,
			}),
	);
	React.useEffect(() => subscribeTabs(() => graphs.prune()), [graphs, subscribeTabs]);
	React.useEffect(() => () => graphs.dispose(), [graphs]);

	const goTo = useMemoizedFn((place: WorkbenchGitGraphRepository, aim: GitGraphAim) =>
		graphs.goTo(place, aim),
	);
	const setAgents = useMemoizedFn((agents: readonly WorkbenchWorkspaceAgentOverviewView[]) =>
		places.setAgents(agents),
	);
	const renderGitGraph = React.useMemo<FileOverlayRenderGitGraph | null>(
		() =>
			repositories === null || workspaceId === null
				? null
				: ({ onFocus, repository, tab }) => {
						const shown = repositories.of(tab);
						return shown === null ? null : (
							<TabGitGraph
								graphs={graphs}
								machine={tab.machine ?? machineOf(workspaceId)}
								otherMachines={otherMachines}
								place={{ repository, tab, workspaceId }}
								repository={shown}
								onFocus={onFocus}
							/>
						);
					},
		[graphs, machineOf, otherMachines, repositories, workspaceId],
	);
	return React.useMemo(
		() => ({ goTo, renderGitGraph, setAgents }),
		[goTo, renderGitGraph, setAgents],
	);
}
