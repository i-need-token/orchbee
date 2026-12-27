import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	ViewProgress,
	ContextMenu,
	ContextMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type { PointerEvent, ReactNode } from 'react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import { NavigationIcon } from '../../../../../navigation-icon';
import type { ProjectWorkspaceState } from '../../../../../project-workspace';
import type { WorkbenchAgentRowEnd } from '../../../../../workbench-layout-storage';
import type { WorkbenchMachineMarks } from '../../../../types/workbench-other-machines';
import type { WorkbenchProgress } from '../../../../hooks/useWorkbenchProgress';
import type { WorkbenchAgentNavigationInput } from '../../../../model/project-workbench-agent-overview';
import { projectIconView } from '../../../../model/workbench-navigation-icon-views';
import type { WorkbenchAgentRowMenuHandlers } from '../../../../utils/workbench-agent-row-menu';

import type { WorkbenchTerminalLocationActivationOrigin } from '../../../../model/workbench-terminal-location-activation';
import { WorkbenchActionContextMenuContent } from '../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import type { WorkbenchActionMenuEntry } from '../../../../types/workbench-action-menu';
import type { WorkbenchWorkspaceAgentOverviewView } from '../../../../types/workbench-agent-overview';
import type { SidebarDragItem } from '../../model/sidebar-drag-destination';
import type { SidebarNavigationGroup } from '../../model/sidebarNavigationGroups';
import type { WorkbenchSidebarWorkspaceLocation } from '../../hooks/useWorkbenchSidebarWorkspaceLocations';
import type { WorkspaceAgentMenu } from '../../hooks/useWorkspaceAgentMenu';
import type { WorkspaceWorktreeMenu } from '../../hooks/useWorkspaceWorktrees';
import type {
	SidebarNavigationIcons,
	WorkbenchProjectNavigationMessages,
	WorkbenchSidebarWorkspaceCreation,
	WorkspaceFileBarMenu,
	WorkspaceMachineMenu,
} from '../../types/workbench-sidebar-types';
import { SidebarTruncationTooltip } from '../sidebar-truncation-tooltip/SidebarTruncationTooltip';
import { WorkbenchSidebarDropdownMenu } from '../workbench-sidebar-dropdown-menu/WorkbenchSidebarDropdownMenu';
import {
	WorkspaceNavigationRow,
	type WorkspaceRowProgress,
} from './components/workspace-navigation-row/WorkspaceNavigationRow';
import { useProjectNavigationMenuFocus } from './hooks/useProjectNavigationMenuFocus';
import {
	navigationMenuAriaKeyShortcuts,
	navigationRowAriaKeyShortcuts,
} from './utils/navigation-menu-shortcuts';
import {
	handleNavigationRowKeyDown,
	suppressDuplicateNavigationContextMenu,
} from './utils/navigation-row-menu';
import { projectNewWorkspaceMenu } from './utils/projectNewWorkspaceMenu';
import styles from './ProjectNavigationItem.module.css';

interface ProjectNavigationItemProps {
	readonly activateWorkspace: (
		workspaceId: string,
		origin: WorkbenchTerminalLocationActivationOrigin,
	) => void;
	readonly activeLocation: ProjectWorkspaceState['activeLocation'];
	/**
	 * The one Project the list shows: it stays unfolded and is not dragged, and its heading, which no
	 * arrow key reaches without the chevron, shows its controls and has them in the Tab order.
	 */
	readonly alone: boolean;
	readonly createWorkspace: (input: WorkbenchSidebarWorkspaceCreation) => void;
	readonly state: ProjectWorkspaceState;
	readonly setWorkspaceProject: (workspaceId: string, projectId: string | null) => void;
	readonly showWorkspaceProjectCreation: (workspaceId: string) => void;
	readonly deleteWorkspace: (workspaceId: string) => void;
	/** Held by a drag: a Project keeps its look and moves with its Workspaces. */
	readonly dragging: boolean;
	readonly expanded: boolean;
	/** Each level's machine where remote nodes run and the Session has saved a machine. */
	readonly machineMarks: WorkbenchMachineMarks | null;
	/** The Workspace a drag holds; a folded group shows it alone while it stands there. */
	readonly heldWorkspaceId: string | null;
	/** The icons of Projects and Workspaces, where the Session keeps what people choose for them. */
	readonly icons: SidebarNavigationIcons | undefined;
	readonly messages: WorkbenchProjectNavigationMessages;
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	readonly acknowledgeAgentCompletion?:
		| ((presentationId: TerminalPresentationId) => void)
		| undefined;
	readonly menuHandlers: WorkbenchAgentRowMenuHandlers;
	readonly group: SidebarNavigationGroup;
	/** The Project's Worktrees ▸, read from its first Workspace, the one named. */
	readonly projectWorktrees: (sourceWorkspaceId: string | null) => WorkbenchActionMenuEntry | null;
	/**
	 * Reads a Workspace's repository again. A Workspace menu calls it for its Workspace when it opens,
	 * and a Project menu for the Project's first Workspace.
	 */
	readonly refreshWorktrees: (workspaceId: string) => void;
	/** Reads a Workspace's repository ahead of its menu, as the pointer or focus comes to its row. */
	readonly prefetchWorktrees: (workspaceId: string) => void;
	readonly onEntryPointerDown: (item: SidebarDragItem, event: PointerEvent<HTMLElement>) => void;
	readonly removeProject: (projectId: string) => void;
	readonly showProjectRename: (projectId: string) => void;
	readonly showWorkspaceRename: (workspaceId: string) => void;
	readonly toggleProjectExpansion: (projectId: string) => void;
	readonly toggleRecentsExpansion: () => void;
	readonly toggleMainAgentRow: (panelId: string) => void;
	readonly toggleWorkspaceAgents: (workspaceId: string) => void;
	readonly workspaceAgentOverviews: readonly WorkbenchWorkspaceAgentOverviewView[];
	readonly agentMenu?: WorkspaceAgentMenu | undefined;
	/** What the person has every Agent row show at its end. */
	readonly agentRowEnd: WorkbenchAgentRowEnd;
	/** Change machine in each Workspace's menu, where remote nodes run. */
	readonly machineMenu?: WorkspaceMachineMenu | undefined;
	/** Reveal in File Bar and View Changes in each Workspace's menu, where the window offers them. */
	readonly fileBarMenu?: WorkspaceFileBarMenu | undefined;
	readonly workspaceLocations: ReadonlyMap<string, WorkbenchSidebarWorkspaceLocation>;
	readonly worktreeMenu: (workspaceId: string) => WorkspaceWorktreeMenu;
}

/**
 * The Project's `+` menu: New Workspace ▸'s rows as one menu, one click shorter, its groups kept
 * apart under their headings, and, with no Project menu beside it, Worktrees ▸ after its leading
 * rows.
 */
function projectAddMenu(
	entry: WorkbenchActionMenuEntry,
	worktrees: WorkbenchActionMenuEntry | null,
): readonly WorkbenchActionMenuEntry[] {
	if (entry.kind !== 'submenu') return [entry];
	return entry.groups.flatMap((group, index): WorkbenchActionMenuEntry[] => [
		...(index === 0 ? [] : [{ id: `${group.id}-separator`, kind: 'separator' as const }]),
		// A group's heading says what its rows are, as the folders' does.
		...(group.label === undefined ? group.commands : [{ ...group, kind: 'group' as const }]),
		...(index === 0 && worktrees !== null ? [worktrees] : []),
	]);
}

export function ProjectNavigationItem({
	activateWorkspace,
	activeLocation,
	alone,
	createWorkspace,
	state,
	setWorkspaceProject,
	showWorkspaceProjectCreation,
	deleteWorkspace,
	dragging,
	expanded,
	machineMarks,
	heldWorkspaceId,
	icons,
	acknowledgeAgentCompletion,
	menuHandlers,
	messages,
	navigateAgent,
	group,
	projectWorktrees,
	refreshWorktrees,
	prefetchWorktrees,
	onEntryPointerDown,
	removeProject,
	showProjectRename,
	showWorkspaceRename,
	toggleProjectExpansion,
	toggleRecentsExpansion,
	toggleMainAgentRow,
	toggleWorkspaceAgents,
	workspaceAgentOverviews,
	agentMenu,
	agentRowEnd,
	machineMenu,
	fileBarMenu,
	workspaceLocations,
	worktreeMenu,
}: ProjectNavigationItemProps): ReactNode {
	const menuFocus = useProjectNavigationMenuFocus();
	const intl = useOrchbeeIntl();
	const { project, workspaces, creations, pendingTitle, busy } = group;
	const rowProgress = ({ files, label, target }: WorkbenchProgress): WorkspaceRowProgress => ({
		files:
			files === null || files.total === 0
				? null
				: intl.formatMessage(
						target.kind === 'close'
							? workbenchMessages.worktreeDeletingFiles
							: workbenchMessages.worktreeCheckingOutFiles,
						// Rounded down, so it says 100% only once no file is left.
						{ share: Math.floor((files.done * 100) / files.total) / 100 },
					),
		label: intl.formatMessage(label),
	});
	const headerProgress = group.progress ?? (expanded ? undefined : busy.values().next().value);
	// A folded heading is never current, but sidebar focus lands on the one hiding the active Workspace.
	const holdsHiddenActiveWorkspace =
		!expanded &&
		activeLocation.kind === 'workspace' &&
		workspaces.some((workspace) => workspace.id === activeLocation.workspaceId);
	// A folded group stays folded under a drag, yet shows the held Workspace standing in it.
	const shownWorkspaces = expanded
		? workspaces
		: workspaces.filter((workspace) => workspace.id === heldWorkspaceId);
	// A Project's Worktrees ▸ reads the repository of its first Workspace, as the TUI's does.
	const worktreeSourceId = workspaces[0]?.id ?? null;
	const worktreesEntry = project === null ? null : projectWorktrees(worktreeSourceId);
	const refreshProjectWorktrees = (open: boolean) => {
		if (open && worktreeSourceId !== null) refreshWorktrees(worktreeSourceId);
	};
	const newWorkspaceMenu =
		project === null
			? null
			: projectNewWorkspaceMenu({
					createWorkspace,
					machineMarks,
					messages,
					project,
				});
	const projectMenuEntries: readonly WorkbenchActionMenuEntry[] =
		project === null || newWorkspaceMenu === null
			? []
			: [
					newWorkspaceMenu,
					...(worktreesEntry === null ? [] : [worktreesEntry]),
					{
						icon: 'edit',
						id: 'rename-project',
						kind: 'command',
						label: messages.projectMenuRename,
						onSelect: () => showProjectRename(project.id),
					},
					...(icons === undefined
						? []
						: [
								{
									icon: 'icon-tile' as const,
									id: 'project-icon',
									kind: 'command' as const,
									label: messages.iconMenu,
									onSelect: () => icons.showChooser({ kind: 'project', projectId: project.id }),
								},
								// A Project that has an icon can go without one again.
								...(icons.choices.projects[project.id] === undefined
									? []
									: [
											{
												icon: 'discard' as const,
												id: 'project-icon-reset',
												kind: 'command' as const,
												label: messages.iconMenuReset,
												onSelect: () => icons.reset({ kind: 'project', projectId: project.id }),
											},
										]),
							]),
					{ id: 'dissolve-project-separator', kind: 'separator' },
					// Dissolving keeps every Workspace, so it is not destructive.
					{
						icon: 'ungroup',
						id: 'dissolve-project',
						kind: 'command',
						label: messages.projectMenuDissolve,
						onSelect: () => removeProject(project.id),
					},
				];
	const name = project?.name ?? pendingTitle ?? messages.recents;
	// A Project shows an icon before its name once a person chose one.
	const icon = project === null ? null : projectIconView(icons?.choices, project);
	const choosingIcon =
		project !== null &&
		icons?.choosing?.kind === 'project' &&
		icons.choosing.projectId === project.id;
	const projectFoldLabel = expanded ? messages.collapseProject : messages.expandProject;
	const recentsFoldLabel = expanded ? messages.collapseRecents : messages.expandRecents;
	const chevronLabel = project === null ? recentsFoldLabel : `${projectFoldLabel}: ${project.name}`;
	// Headings are never current and never filled; only the chevron folds the group. It shows while
	// the group is folded, and while open only under the pointer or focus, as the TUI's does.
	const headingContent = (
		<>
			{headerProgress === undefined ? null : (
				<ViewProgress label={intl.formatMessage(headerProgress.label)} />
			)}
			{icon === null ? null : (
				<span className={styles['headingIcon']}>
					<NavigationIcon size='heading' view={icon} />
				</span>
			)}
			<SidebarTruncationTooltip content={name} render={<span className={styles['headingName']} />}>
				{name}
			</SidebarTruncationTooltip>
			{pendingTitle === null && !alone && (
				<button
					aria-expanded={expanded}
					aria-keyshortcuts={project === null ? undefined : navigationRowAriaKeyShortcuts}
					aria-label={chevronLabel}
					className={styles['chevron']}
					data-holds-active-workspace={holdsHiddenActiveWorkspace || undefined}
					data-navigation-reorder-excluded='true'
					data-sidebar-nav='heading'
					data-slot={project === null ? 'workbench-sidebar-recents' : 'workbench-sidebar-project'}
					tabIndex={-1}
					type='button'
					onClick={() =>
						project === null ? toggleRecentsExpansion() : toggleProjectExpansion(project.id)
					}
				>
					<span className={styles['chevronIcon']} data-open={expanded || undefined}>
						<ProductIcon name='chevron-right' size='disclosure' />
					</span>
				</button>
			)}
		</>
	);
	return (
		<li
			className={styles['project']}
			data-dragging={dragging || undefined}
			data-project-id={project?.id}
		>
			{project === null || newWorkspaceMenu === null || group.progress !== undefined ? (
				// Recents only folds: it has no menu and is neither held nor a destination.
				<div
					className={styles['heading']}
					data-recents-row={(project === null && pendingTitle === null) || undefined}
				>
					{headingContent}
				</div>
			) : (
				<ContextMenu
					onOpenChange={(open, details) => {
						refreshProjectWorktrees(open);
						menuFocus.onOpenChange(null, open, details);
					}}
				>
					<ContextMenuTrigger
						render={
							<div
								className={styles['heading']}
								data-alone={alone || undefined}
								data-choosing-icon={choosingIcon || undefined}
								data-drag-entry='project'
								data-drag-id={project.id}
								data-navigation-icon-row=''
								data-navigation-reorder-row='true'
								data-project-reorder-row='true'
								onContextMenuCapture={suppressDuplicateNavigationContextMenu}
								onKeyDown={(event) =>
									handleNavigationRowKeyDown(event, () => showProjectRename(project.id))
								}
								onPointerDown={
									alone
										? undefined
										: (event) => onEntryPointerDown({ id: project.id, kind: 'project' }, event)
								}
							/>
						}
					>
						{headingContent}
						<span className={styles['tools']}>
							<Tooltip>
								<WorkbenchSidebarDropdownMenu
									onOpenChange={refreshProjectWorktrees}
									entries={projectAddMenu(newWorkspaceMenu, worktreesEntry)}
									trigger={
										<TooltipTrigger
											render={
												<button
													aria-label={`${messages.createWorkspace}: ${project.name}`}
													className={styles['tool']}
													data-navigation-reorder-excluded='true'
													tabIndex={alone ? 0 : -1}
													type='button'
												/>
											}
										/>
									}
									triggerContent={<ProductIcon name='add' />}
								/>
								<TooltipContent side='bottom'>{messages.createWorkspace}</TooltipContent>
							</Tooltip>
							<Tooltip>
								<WorkbenchSidebarDropdownMenu
									onOpenChange={refreshProjectWorktrees}
									entries={projectMenuEntries}
									trigger={
										<TooltipTrigger
											render={
												<button
													aria-label={`${messages.projectOptions}: ${project.name}`}
													aria-keyshortcuts={navigationMenuAriaKeyShortcuts}
													className={styles['tool']}
													data-navigation-menu-trigger='true'
													data-navigation-reorder-excluded='true'
													tabIndex={alone ? 0 : -1}
													type='button'
												/>
											}
										/>
									}
									triggerContent={<ProductIcon name='ellipsis' />}
								/>
								<TooltipContent side='bottom'>{messages.projectOptions}</TooltipContent>
							</Tooltip>
						</span>
					</ContextMenuTrigger>
					<WorkbenchActionContextMenuContent
						entries={projectMenuEntries}
						finalFocus={(closeType) => menuFocus.finalFocus(null, closeType)}
					/>
				</ContextMenu>
			)}
			{(shownWorkspaces.length > 0 || creations.length > 0) && (
				<ul className={styles['workspaceList']}>
					{shownWorkspaces.map((workspace) => {
						const progress = busy.get(workspace.id);
						if (progress?.target.kind === 'close' || progress?.target.kind === 'close-project')
							return (
								<WorkspaceNavigationRow
									key={workspace.id}
									pendingName={workspace.name}
									progress={rowProgress(progress)}
								/>
							);
						return (
							<WorkspaceNavigationRow
								key={workspace.id}
								progress={progress === undefined ? undefined : rowProgress(progress)}
								active={
									activeLocation.kind === 'workspace' && activeLocation.workspaceId === workspace.id
								}
								activateWorkspace={activateWorkspace}
								agentOverview={workspaceAgentOverviews.find(
									(overview) => overview.workspaceId === workspace.id,
								)}
								agentMenu={agentMenu}
								agentRowEnd={agentRowEnd}
								machineMenu={machineMenu}
								fileBarMenu={fileBarMenu}
								deleteWorkspace={deleteWorkspace}
								dragging={workspace.id === heldWorkspaceId}
								icons={icons}
								location={workspaceLocations.get(workspace.id)}
								menuFocus={menuFocus}
								messages={messages}
								navigateAgent={navigateAgent}
								acknowledgeAgentCompletion={acknowledgeAgentCompletion}
								menuHandlers={menuHandlers}
								onPointerDown={(event) =>
									onEntryPointerDown({ id: workspace.id, kind: 'workspace' }, event)
								}
								prefetchWorktrees={prefetchWorktrees}
								refreshWorktrees={refreshWorktrees}
								setWorkspaceProject={setWorkspaceProject}
								showWorkspaceProjectCreation={showWorkspaceProjectCreation}
								showWorkspaceRename={showWorkspaceRename}
								state={state}
								toggleMainAgentRow={toggleMainAgentRow}
								toggleWorkspaceAgents={toggleWorkspaceAgents}
								workspace={workspace}
								worktrees={worktreeMenu(workspace.id)}
								machineMark={machineMarks?.workspaces[workspace.id] ?? null}
								machineMarks={machineMarks}
							/>
						);
					})}
					{creations.map((creation) => (
						<WorkspaceNavigationRow
							key={`creating-${creation.id}`}
							pendingName={creation.name || messages.createWorkspace}
							progress={rowProgress(creation)}
						/>
					))}
				</ul>
			)}
		</li>
	);
}
