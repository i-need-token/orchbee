import {
	ContextMenu,
	ContextMenuTrigger,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { ProjectWorkspaceState } from '../../../project-workspace';
import type { WorkbenchClientUpdateView } from '../../hooks/useWorkbenchClientUpdate';
import type { WorkbenchProgress } from '../../hooks/useWorkbenchProgress';
import { listedNavigation, sidebarGroupKey } from './model/sidebar-listed-group';
import { sidebarNavigationGroups } from './model/sidebarNavigationGroups';
import type { WorkbenchAgentNavigationInput } from '../../model/project-workbench-agent-overview';
import type { WorkbenchAgentRowMenuHandlers } from '../../utils/workbench-agent-row-menu';

import { useWorkspaceCreationActivation } from '../../hooks/useWorkspaceCreationActivation';
import { useWorkspaceWorktrees } from '../../hooks/useWorkspaceWorktrees';
import type { WorkbenchTerminalLocationActivationOrigin } from '../../model/workbench-terminal-location-activation';
import { ignorePortaledMenuRequest } from '../../utils/ignorePortaledMenuRequest';
import { NameDialog } from '../name-dialog/NameDialog';
import { ProjectRenameDialog } from '../project-rename-dialog/ProjectRenameDialog';
import { WorkbenchActionContextMenuContent } from '../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { SidebarNavigationIconChooser } from './components/sidebar-navigation-icon-chooser/SidebarNavigationIconChooser';
import { ProjectNavigationItem } from './components/project-navigation-item/ProjectNavigationItem';
import { SidebarLimits } from './components/sidebar-limits/SidebarLimits';
import { SidebarRowCard } from './components/sidebar-row-card/SidebarRowCard';
import { SidebarUpdateNotice } from './components/sidebar-update-notice/SidebarUpdateNotice';
import { StarHintCard } from './components/star-hint-card/StarHintCard';
import { useWorkbenchSidebar } from './hooks/useWorkbenchSidebar';
import type { WorkbenchDragHover } from '../../model/WorkbenchDragHover';
import { useSidebarDragRest } from './hooks/useSidebarDragRest';
import { useSidebarDrag } from './hooks/useSidebarDrag';
import { useSidebarNavigationIcons } from './hooks/useSidebarNavigationIcons';
import { useSidebarScrollbar } from './hooks/useSidebarScrollbar';
import { useWorkbenchSidebarFocusRequest } from './hooks/useWorkbenchSidebarFocusRequest';
import { useWorkbenchSidebarKeyboard } from './hooks/useWorkbenchSidebarKeyboard';
import { useWorkbenchSidebarWorkspaceLocations } from './hooks/useWorkbenchSidebarWorkspaceLocations';
import { useWorkspaceAgentMenu } from './hooks/useWorkspaceAgentMenu';
import type {
	WorkbenchProjectNavigationMessages,
	WorkbenchSidebarWorkspaceCreation,
	WorkbenchWorktreeCommands,
	WorkspaceFileBarMenu,
	WorkspaceMachineMenu,
} from './types/workbench-sidebar-types';
import type { WorkbenchActionContextMenuEntry } from '../../types/workbench-action-menu';
import type { WorkbenchWorkspaceAgentOverviewView } from '../../types/workbench-agent-overview';
import type { WorkbenchSidebarRowEndChoice } from '../../types/workbench-sidebar-row-end';
import type { WorkbenchWorkspaceAgentLaunch } from '../../types/workbench-agent-start';
import type { WorkbenchWorkspaceLocationSource } from '../../types/workbench-workspace-location';
import type { WorkbenchLimitsView } from '../../types/workbench-limits';
import type { WorkbenchMachineMarks } from '../../types/workbench-other-machines';
import type { WorkbenchMachineMenu } from '../../types/workbench-machine-menu';
import type { WorkbenchNavigationIcons } from '../../types/workbench-navigation-icons';
import styles from './WorkbenchSidebar.module.css';

interface WorkbenchSidebarProps {
	readonly progress: readonly WorkbenchProgress[];
	/** What the rows show at their end, which their cards and the list's menu choose. */
	readonly rowEnd: WorkbenchSidebarRowEndChoice;
	/** Shows a Workspace a dragged content or Panel rests over; absent where contents do not move. */
	readonly contentDragHover?: WorkbenchDragHover | undefined;
	readonly activateWorkspace: (
		workspaceId: string,
		origin: WorkbenchTerminalLocationActivationOrigin,
	) => void;
	readonly createWorkspace: (input?: WorkbenchSidebarWorkspaceCreation) => void;
	readonly setWorkspaceProject: (workspaceId: string, projectId: string | null) => void;
	readonly createWorkspaceProject: (workspaceId: string, name: string) => void;
	readonly deleteWorkspace: (workspaceId: string) => void;
	/** Reveal in File Bar and View Changes in each Workspace's menu, where the window offers them. */
	readonly fileBarMenu?: WorkspaceFileBarMenu | undefined;
	/**
	 * A development or test build's marker, which the footer exists for: its word, the checkout name
	 * when the build came from one, and the tooltip that names both in full. A development server's
	 * marker links to the page for developers it serves, which the tooltip names too.
	 */
	readonly environmentMarker?:
		| {
				readonly checkout: string | null;
				readonly description: string | null;
				readonly label: string;
				readonly page: { readonly href: string; readonly label: string } | null;
		  }
		| undefined;
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	readonly acknowledgeAgentCompletion?:
		| ((presentationId: TerminalPresentationId) => void)
		| undefined;
	readonly menuHandlers: WorkbenchAgentRowMenuHandlers;
	readonly focusRequest: number;
	readonly label: string;
	readonly onSearch: (returnFocus: HTMLElement) => void;
	readonly onShortcuts?: (() => void) | undefined;
	/** Opens the page of what an update brings; absent where the host has none. */
	readonly onShowReleaseNotes?: (() => void) | undefined;
	/** Each level's machine where remote nodes run and the Session has saved a machine. */
	readonly machineMarks?: WorkbenchMachineMarks | null | undefined;
	/** What the accounts of the person's Agents may still use, where the Session's machines say it. */
	readonly limits?: WorkbenchLimitsView | undefined;
	/** Change machine at every level, where the Session offers it. */
	readonly machineMenu?: WorkbenchMachineMenu | undefined;
	/** The icons people chose for Projects and Workspaces, where the Session keeps them. */
	readonly navigationIcons?: WorkbenchNavigationIcons | undefined;
	readonly projectLabel: string;
	readonly projectNavigationMessages: WorkbenchProjectNavigationMessages;
	readonly projectWorkspaceState: ProjectWorkspaceState;
	readonly subscribeNavigation: (listener: () => void) => () => void;
	readonly removeProject: (projectId: string) => void;
	/** The modifier that moves a row with ↑ and ↓: ⌘ on macOS, where ⌃↑ opens Mission Control. */
	readonly reorderModifier: 'ctrl' | 'meta';
	readonly reorderProject: (projectId: string, beforeProjectId: string | null) => Promise<unknown>;
	/** Moves a Workspace before another of `projectId`'s, or to the end of that list when null. */
	readonly moveWorkspace: (
		workspaceId: string,
		projectId: string | null,
		beforeWorkspaceId: string | null,
	) => Promise<unknown>;
	readonly renameProject: (projectId: string, name: string) => void;
	readonly returnToTerminal?: (() => void) | undefined;
	/** The menu of the list as a whole, which every part of it without a menu of its own opens. */
	readonly sidebarMenu: readonly WorkbenchActionContextMenuEntry[];
	/** The one-time hint that asks for a star, above the footer, present only while it shows. */
	readonly starHint?: { readonly onClose: () => void; readonly onStar: () => void } | undefined;
	readonly toggleProjectExpansion: (projectId: string) => void;
	readonly toggleRecentsExpansion: () => void;
	readonly toggleMainAgentRow: (panelId: string) => void;
	readonly toggleWorkspaceAgents: (workspaceId: string) => void;
	/** What the host offers to update to, which the notice above the footer says while it is ready. */
	readonly update?: WorkbenchClientUpdateView | undefined;
	readonly updateWorkspace: (workspaceId: string, name: string) => void;
	readonly workspaceAgentOverviews: readonly WorkbenchWorkspaceAgentOverviewView[];
	readonly workspaceAgentLaunch?: WorkbenchWorkspaceAgentLaunch | undefined;
	readonly workspaceLocationSource?: WorkbenchWorkspaceLocationSource | undefined;
	/** Absent where the authority cannot reach Git for its Workspaces. */
	readonly worktreeCommands?: WorkbenchWorktreeCommands | undefined;
}

// The Workbench renders on every Tab switch and focus move; the sidebar, its largest region, renders
// only when one of its inputs changes.
export const WorkbenchSidebar = React.memo(function WorkbenchSidebar({
	progress,
	rowEnd,
	contentDragHover,
	activateWorkspace,
	createWorkspace,
	setWorkspaceProject,
	createWorkspaceProject,
	deleteWorkspace,
	environmentMarker,
	fileBarMenu,
	acknowledgeAgentCompletion,
	menuHandlers,
	navigateAgent,
	focusRequest,
	label,
	limits,
	onSearch,
	onShortcuts,
	onShowReleaseNotes,
	machineMarks = null,
	machineMenu,
	navigationIcons,
	projectLabel,
	projectNavigationMessages,
	projectWorkspaceState,
	subscribeNavigation,
	removeProject,
	reorderModifier,
	reorderProject,
	moveWorkspace,
	renameProject,
	returnToTerminal,
	sidebarMenu,
	starHint,
	toggleProjectExpansion,
	toggleRecentsExpansion,
	toggleMainAgentRow,
	toggleWorkspaceAgents,
	update,
	updateWorkspace,
	workspaceAgentOverviews,
	workspaceAgentLaunch,
	workspaceLocationSource,
	worktreeCommands,
}: WorkbenchSidebarProps): React.ReactNode {
	const workspaceLocations = useWorkbenchSidebarWorkspaceLocations(workspaceLocationSource);
	const agentMenu = useWorkspaceAgentMenu(workspaceAgentLaunch);
	const rootReference = useWorkbenchSidebarFocusRequest(focusRequest);
	useSidebarDragRest(rootReference, contentDragHover);
	const view = useWorkbenchSidebar(projectWorkspaceState);
	const icons = useSidebarNavigationIcons(navigationIcons);
	const locationNameMessages = {
		cancel: projectNavigationMessages.cancel,
		close: projectNavigationMessages.close,
		nameTooLong: projectNavigationMessages.nameTooLong,
	};
	const locationNameBlank = {
		kind: 'refuse',
		reason: projectNavigationMessages.nameRequired,
	} as const;
	const workspaceActivation = useWorkspaceCreationActivation({
		subscribeNavigation,
		activateWorkspace: (workspaceId) => activateWorkspace(workspaceId, 'other'),
		projectWorkspaceState,
	});
	// Where the rail has the list show one group, only it and its Workspaces are listed and take part
	// in a drag; menus and dialogs still reach every Project.
	const listedGroup = sidebarGroupKey(projectWorkspaceState.sidebarScope);
	const listedState = React.useMemo(
		() => listedNavigation(projectWorkspaceState),
		[projectWorkspaceState],
	);
	const drag = useSidebarDrag({
		holdWorkspace: (workspaceId) => {
			const { activeLocation } = projectWorkspaceState;
			if (activeLocation.kind === 'workspace' && activeLocation.workspaceId === workspaceId) return;
			workspaceActivation.cancel();
			activateWorkspace(workspaceId, 'other');
		},
		moveWorkspace,
		reorderProject,
		state: listedState,
	});
	// While a drag shows a move, the list shows its order; everything else stays canonical.
	const shownState = React.useMemo(
		() => (drag.order === listedState ? listedState : { ...listedState, ...drag.order }),
		[drag.order, listedState],
	);
	const heldWorkspaceId = drag.held?.kind === 'workspace' ? drag.held.id : null;
	const navigationGroups = React.useMemo(() => {
		const groups = sidebarNavigationGroups(shownState, progress);
		// A Project that is closing keeps its place among all of them, and none in another's list.
		return listedGroup === null ? groups : groups.filter(({ key }) => key === listedGroup);
	}, [listedGroup, progress, shownState]);
	// Where remote nodes run, a Workspace changes the machine it runs on as every level does; its list
	// says itself when it opens.
	const workspaceMachineMenu = React.useMemo<WorkspaceMachineMenu | undefined>(
		() =>
			machineMenu === undefined
				? undefined
				: {
						submenu: (workspace, worktree) =>
							machineMenu({ kind: 'workspace', workspaceId: workspace.id, worktree }),
					},
		[machineMenu],
	);
	const projectRename = view.projectRename;
	const workspaceProjectCreation = view.workspaceProjectCreation;
	const workspaceRename = view.workspaceRename;
	const keyboard = useWorkbenchSidebarKeyboard({
		activateWorkspace: (workspaceId) => {
			workspaceActivation.cancel();
			activateWorkspace(workspaceId, 'keyboard');
		},
		createWorkspace: () => {
			workspaceActivation.cancel();
			createWorkspace();
		},
		onSearch,
		onShortcuts,
		reorderModifier,
		reorderProject,
		moveWorkspace,
		returnToTerminal,
		state: projectWorkspaceState,
	});
	const scrollbar = useSidebarScrollbar(keyboard.listReference);
	const workspaceWorktrees = useWorkspaceWorktrees({
		beginWorkspaceActivation: workspaceActivation.begin,
		commands: worktreeCommands,
		locations: workspaceLocations,
	});
	return (
		<>
			<aside
				aria-label={label}
				className={styles['root']}
				data-slot='workbench-sidebar'
				ref={rootReference}
			>
				<div ref={scrollbar.sectionReference} className={styles['projectSection']}>
					<ContextMenu>
						<ContextMenuTrigger
							render={
								<div
									ref={keyboard.listReference}
									className={styles['projectRegion']}
									data-navigation-reorder-scroll='true'
									data-slot='workbench-sidebar-list'
									onBlur={keyboard.onBlur}
									onFocus={keyboard.onFocus}
									onKeyDown={keyboard.onKeyDown}
								/>
							}
							onContextMenu={ignorePortaledMenuRequest}
							onTouchStart={ignorePortaledMenuRequest}
						>
							{/* Project and Recents headings name the groups; the list shows no heading of its own. */}
							<ul
								aria-label={projectLabel}
								className={styles['projectList']}
								data-sidebar-dragging={drag.held === null ? undefined : drag.held.kind}
							>
								{navigationGroups.map((group) => (
									<ProjectNavigationItem
										key={group.key}
										alone={listedGroup !== null}
										machineMarks={machineMarks}
										activateWorkspace={(workspaceId, origin) => {
											workspaceActivation.cancel();
											activateWorkspace(workspaceId, origin);
										}}
										activeLocation={projectWorkspaceState.activeLocation}
										createWorkspace={createWorkspace}
										deleteWorkspace={deleteWorkspace}
										expanded={
											listedGroup !== null ||
											(group.project === null
												? group.pendingTitle !== null || projectWorkspaceState.recentsExpanded
												: projectWorkspaceState.expandedProjectIds.includes(group.project.id))
										}
										dragging={
											group.project !== null &&
											drag.held?.kind === 'project' &&
											drag.held.id === group.project.id
										}
										heldWorkspaceId={heldWorkspaceId}
										icons={icons}
										messages={projectNavigationMessages}
										navigateAgent={(input) => {
											workspaceActivation.cancel();
											navigateAgent(input);
										}}
										acknowledgeAgentCompletion={acknowledgeAgentCompletion}
										menuHandlers={menuHandlers}
										group={group}
										projectWorktrees={workspaceWorktrees.projectEntry}
										prefetchWorktrees={workspaceWorktrees.prefetch}
										refreshWorktrees={workspaceWorktrees.refresh}
										onEntryPointerDown={drag.onEntryPointerDown}
										removeProject={removeProject}
										showProjectRename={view.showProjectRename}
										showWorkspaceRename={view.showWorkspaceRename}
										toggleProjectExpansion={toggleProjectExpansion}
										toggleRecentsExpansion={toggleRecentsExpansion}
										toggleMainAgentRow={toggleMainAgentRow}
										toggleWorkspaceAgents={toggleWorkspaceAgents}
										workspaceAgentOverviews={workspaceAgentOverviews}
										agentMenu={agentMenu}
										rowEnd={rowEnd.shown}
										machineMenu={workspaceMachineMenu}
										fileBarMenu={fileBarMenu}
										workspaceLocations={workspaceLocations}
										worktreeMenu={workspaceWorktrees.menu}
										state={listedGroup === null ? shownState : projectWorkspaceState}
										setWorkspaceProject={setWorkspaceProject}
										showWorkspaceProjectCreation={view.showWorkspaceProjectCreation}
									/>
								))}
							</ul>
							{/* The drop area exists only while a Project is dragged, after the last one. */}
							{drag.dropArea === null ? null : (
								<div
									className={styles['dropArea']}
									data-hovered={drag.dropAreaHovered || undefined}
									data-sidebar-drop-area={drag.dropArea}
								>
									{projectNavigationMessages.dropEndOfProjects}
								</div>
							)}
						</ContextMenuTrigger>
						<WorkbenchActionContextMenuContent entries={sidebarMenu} />
					</ContextMenu>
					<span aria-hidden='true' className={styles['scrollEdge']} data-edge='start' />
					<span aria-hidden='true' className={styles['scrollEdge']} data-edge='end' />
					<div
						ref={scrollbar.scrollbarReference}
						aria-hidden='true'
						className={styles['scrollbar']}
						data-slot='workbench-sidebar-scrollbar'
					>
						<span className={styles['scrollThumb']} />
					</div>
				</div>
				{/* Holds the raised copy of a dragged row, so it outlives the row's move between lists. */}
				<div aria-hidden='true' className={styles['dragLayer']} data-sidebar-drag-layer='true' />
				{update?.shows === 'sign' ? (
					<SidebarUpdateNotice
						source={update.source}
						onShowReleaseNotes={onShowReleaseNotes}
						onUpdate={update.onUpdate}
					/>
				) : null}
				{starHint === undefined ? null : (
					<StarHintCard
						onClose={starHint.onClose}
						onStar={starHint.onStar}
						returnFocus={returnToTerminal}
					/>
				)}
				{limits === undefined ? null : (
					<SidebarLimits machineMarks={machineMarks} menu={sidebarMenu} view={limits} />
				)}
				{environmentMarker === undefined ? null : (
					<div className={styles['footer']}>
						<Tooltip
							disabled={environmentMarker.description === null && environmentMarker.page === null}
						>
							<TooltipTrigger
								render={
									environmentMarker.page === null ? (
										<span
											className={styles['environment']}
											data-slot='workbench-sidebar-environment'
										/>
									) : (
										<a
											className={styles['environment']}
											data-slot='workbench-sidebar-environment'
											href={environmentMarker.page.href}
										/>
									)
								}
							>
								{/* Anchors the first line, so even the word wraps out of sight when it cannot fit. */}
								<span aria-hidden='true' className={styles['environmentAnchor']} />
								<span className={styles['environmentPart']}>
									<span className={styles['environmentText']}>{environmentMarker.label}</span>
								</span>
								{environmentMarker.checkout === null ? null : (
									<span className={styles['environmentPart']} data-checkout=''>
										<span aria-hidden='true' className={styles['environmentText']}>
											·
										</span>
										<span className={styles['environmentText']}>{environmentMarker.checkout}</span>
									</span>
								)}
							</TooltipTrigger>
							<TooltipContent side='top'>
								{environmentMarker.description}
								{environmentMarker.description !== null && environmentMarker.page !== null ? (
									<br />
								) : null}
								{environmentMarker.page?.label}
							</TooltipContent>
						</Tooltip>
					</div>
				)}
			</aside>
			<SidebarRowCard
				agentOverviews={workspaceAgentOverviews}
				listReference={keyboard.listReference}
				locations={workspaceLocations}
				machineMarks={machineMarks}
				messages={projectNavigationMessages}
				rowEnd={rowEnd}
				shortenFolder={workspaceLocationSource?.shortenFolder}
				state={projectWorkspaceState}
			/>
			{navigationIcons === undefined || icons === undefined || icons.choosing === null ? null : (
				<SidebarNavigationIconChooser
					// Each Project and Workspace opens the chooser anew, on the page of its own picture.
					key={
						icons.choosing.kind === 'project'
							? `project-${icons.choosing.projectId}`
							: `workspace-${icons.choosing.workspaceId}`
					}
					choose={navigationIcons.choose}
					icons={icons}
					messages={projectNavigationMessages.iconPicker}
					root={rootReference}
					state={projectWorkspaceState}
					target={icons.choosing}
				/>
			)}
			{projectRename === null ? null : (
				<ProjectRenameDialog
					messages={projectNavigationMessages}
					onClose={projectRename.close}
					onRename={renameProject}
					project={projectRename.project}
				/>
			)}
			{workspaceProjectCreation === null ? null : (
				<NameDialog
					blank={locationNameBlank}
					messages={locationNameMessages}
					name={workspaceProjectCreation.name}
					onClose={workspaceProjectCreation.close}
					onNameChange={workspaceProjectCreation.setName}
					onSubmit={(name) => {
						createWorkspaceProject(workspaceProjectCreation.workspaceId, name);
						workspaceProjectCreation.close();
					}}
					submitLabel={projectNavigationMessages.create}
					title={projectNavigationMessages.workspaceCreateProject}
				/>
			)}
			{workspaceRename === null ? null : (
				<NameDialog
					blank={locationNameBlank}
					messages={locationNameMessages}
					name={workspaceRename.name}
					onClose={workspaceRename.close}
					onNameChange={workspaceRename.setName}
					onSubmit={(name) => {
						updateWorkspace(workspaceRename.workspace.id, name);
						workspaceRename.close();
					}}
					submitLabel={projectNavigationMessages.renameSubmit}
					title={projectNavigationMessages.workspaceRenameTitle}
				/>
			)}
		</>
	);
});
