import {
	ContextMenu,
	ContextMenuTrigger,
	ProductIcon,
	type ProductIconName,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import { NavigationIcon } from '../../../../../../../navigation-icon';
import type {
	ProjectWorkspaceState,
	WorkbenchWorkspace,
} from '../../../../../../../project-workspace';
import type { WorkbenchSidebarRowEnd } from '../../../../../../../workbench-layout-storage';
import type { WorkbenchAgentNavigationInput } from '../../../../../../model/project-workbench-agent-overview';
import { workspaceIconView } from '../../../../../../model/workbench-navigation-icon-views';
import type { WorkbenchTerminalLocationActivationOrigin } from '../../../../../../model/workbench-terminal-location-activation';
import type { WorkbenchActionMenuEntry } from '../../../../../../types/workbench-action-menu';
import type {
	WorkbenchMainAgentRowView,
	WorkbenchWorkspaceAgentOverviewView,
} from '../../../../../../types/workbench-agent-overview';
import type {
	WorkbenchMachineMarks,
	WorkbenchWorkspaceMachineMark,
} from '../../../../../../types/workbench-other-machines';
import type { WorkbenchAgentRowMenuHandlers } from '../../../../../../utils/workbench-agent-row-menu';
import { WorkbenchActionContextMenuContent } from '../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { WorkbenchSidebarWorkspaceLocation } from '../../../../hooks/useWorkbenchSidebarWorkspaceLocations';
import type { WorkspaceAgentMenu } from '../../../../hooks/useWorkspaceAgentMenu';
import type { StartWorkMenus } from '../../../../../../hooks/useStartWorkMenus';
import type {
	SidebarNavigationIcons,
	WorkbenchProjectNavigationMessages,
	WorkspaceFileBarMenu,
	WorkspaceMachineMenu,
} from '../../../../types/workbench-sidebar-types';
import { sidebarRowMachine } from '../../../../utils/sidebarRowMachine';
import { WorkbenchSidebarDropdownMenu } from '../../../workbench-sidebar-dropdown-menu/WorkbenchSidebarDropdownMenu';
import type { ProjectNavigationMenuFocus } from '../../hooks/useProjectNavigationMenuFocus';
import {
	navigationMenuAriaKeyShortcuts,
	navigationRowAriaKeyShortcuts,
} from '../../../../../../utils/navigation-menu-shortcuts';
import { workbenchWorkspaceLineUnderName } from '../../../../../../utils/workbench-workspace-location-line';
import {
	handleNavigationRowKeyDown,
	suppressDuplicateNavigationContextMenu,
} from '../../utils/navigation-row-menu';
import { workspaceMoveToProjectMenu } from '../../utils/workspaceMoveToProjectMenu';
import { WorkspaceAgentList } from '../workspace-agent-list/WorkspaceAgentList';
import { WorkspaceAgentStatusLine } from '../workspace-agent-status-line/WorkspaceAgentStatusLine';
import { WorkspaceMainAgentLine } from '../workspace-main-agent-line/WorkspaceMainAgentLine';
import styles from './WorkspaceNavigationRow.module.css';

/** Ends the File Bar's group at the head of the menu. */
const FILE_BAR_SEPARATOR: WorkbenchActionMenuEntry = {
	id: 'file-bar-separator',
	kind: 'separator',
};

/** What leads the name: this computer's folder, another machine's globe, or its disconnect sign. */
type WorkspaceLead = 'disconnected' | 'folder' | 'machine';

/**
 * A Workspace's Agents in words. Folded, the row speaks for its hidden rows: the one main Agent row
 * its third line names, or every state the line shows.
 */
function workspaceAgentSummary(
	overview: WorkbenchWorkspaceAgentOverviewView,
	mainLineRow: WorkbenchMainAgentRowView | undefined,
): string {
	if (mainLineRow !== undefined) return mainLineRow.accessibleLabel;
	if (overview.expanded) {
		return `${overview.countLabel}. ${overview.agentLabel}: ${overview.status.status}`;
	}
	return `${overview.countLabel}. ${overview.agentLabel}: ${overview.foldedStatusLabel}`;
}

function leadIcon(lead: WorkspaceLead, expanded: boolean): ProductIconName {
	if (lead === 'machine') return 'globe';
	if (lead === 'disconnected') return 'debug-disconnect';
	return expanded ? 'folder-opened' : 'folder';
}

/** What runs on a Workspace, in words. */
export interface WorkspaceRowProgress {
	/** How far the files of its Worktree are, while the command writes or deletes them. */
	readonly files: string | null;
	readonly label: string;
}

/** Shows how far the files are in place of the label, which alone is read out, and only once. */
function WorkspaceProgressText({
	progress: { files, label },
}: {
	readonly progress: WorkspaceRowProgress;
}): ReactNode {
	if (files === null) return label;
	return (
		<>
			<span aria-hidden='true'>{files}</span>
			<span className={styles['spoken']}>{label}</span>
		</>
	);
}

interface WorkspaceNavigationRowProps {
	readonly progress?: WorkspaceRowProgress | undefined;
	readonly active: boolean;
	readonly activateWorkspace: (
		workspaceId: string,
		origin: WorkbenchTerminalLocationActivationOrigin,
	) => void;
	readonly agentOverview: WorkbenchWorkspaceAgentOverviewView | undefined;
	readonly agentMenu?: WorkspaceAgentMenu | undefined;
	/** What the person has the rows show at their end. */
	readonly rowEnd: WorkbenchSidebarRowEnd;
	/** Change machine, where the window holds other machines' Sessions. */
	readonly machineMenu?: WorkspaceMachineMenu | undefined;
	/** Reveal in File Bar, View Changes and Open Git Graph, where the window offers them. */
	readonly fileBarMenu?: WorkspaceFileBarMenu | undefined;
	readonly deleteWorkspace: (workspaceId: string) => void;
	/** Held by a drag: it stands where it would land, its disclosure and Agent rows tucked away. */
	readonly dragging: boolean;
	/** The icons of Projects and Workspaces, where the Session keeps what people choose for them. */
	readonly icons: SidebarNavigationIcons | undefined;
	/** The machine the Workspace runs on where it is another than this computer, shown here or not. */
	readonly machineMark: WorkbenchWorkspaceMachineMark | null;
	/** Each level's machine, which the rows of its Agents may name. */
	readonly machineMarks: WorkbenchMachineMarks | null;
	readonly location: WorkbenchSidebarWorkspaceLocation | undefined;
	readonly menuFocus: ProjectNavigationMenuFocus;
	readonly messages: WorkbenchProjectNavigationMessages;
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	readonly acknowledgeAgentCompletion?:
		| ((presentationId: TerminalPresentationId) => void)
		| undefined;
	readonly menuHandlers: WorkbenchAgentRowMenuHandlers;
	readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
	readonly setWorkspaceProject: (workspaceId: string, projectId: string | null) => void;
	readonly showWorkspaceProjectCreation: (workspaceId: string) => void;
	readonly showWorkspaceRename: (workspaceId: string) => void;
	/** The rows that start work from the Workspace, and what it may do with its own worktrees. */
	readonly startWork: StartWorkMenus;
	readonly state: ProjectWorkspaceState;
	readonly toggleMainAgentRow: (panelId: string) => void;
	readonly toggleWorkspaceAgents: (workspaceId: string) => void;
	readonly workspace: WorkbenchWorkspace;
}

/**
 * One Workspace in two lines, and a third while its Agents are folded. Line 1 leads with a folder,
 * open while the Agent rows show, or on another machine than this computer with a server in that
 * machine's color, which a disconnect sign in the warning color replaces while the machine is
 * disconnected; under the pointer or focus a Workspace with Agents shows its fold chevron there.
 * A Workspace's own icon leads in place of the folder and of the other machine's sign: the letters of
 * its name in a color of its own while it is in a Project, and whatever a person chose for it
 * anywhere. The name follows; under the pointer or focus the row tools end the line, in room kept for
 * them, so the name keeps its width. Line 2 names the branch, else the folder, and ends with the other
 * machine, as `@` alone until the Workspace is current, under the pointer or focused; neither that mark
 * nor the server sign shows where the person hides the machine. On a disconnected machine line 2 ends
 * with a warning instead, Blocked while an Orchbee running as administrator keeps the machine
 * connections, and the row dims. For folded Agents, line 3 shows the main Agent's glyph and title,
 * which end as its own row does, or the main Agents' status lines. The Sidebar's card beside the row
 * says the rest: the whole folder, the machine, the changes and the Agents' states in words. The fold
 * chevron and tools act on their own. A press elsewhere selects the Workspace, and a right-click
 * anywhere opens its menu.
 */
export function WorkspaceNavigationRow(
	props:
		| WorkspaceNavigationRowProps
		| { readonly pendingName: string; readonly progress: WorkspaceRowProgress },
): ReactNode {
	// Match the two lines of the future Workspace without making it a navigation or drag target.
	if ('pendingName' in props) {
		return (
			<li className={styles['workspace']}>
				<div className={styles['row']} role='status'>
					<span className={styles['line1']}>
						<span className={styles['lead']} aria-hidden='true'>
							<span className={styles['spinner']}>
								<ProductIcon name='loading' />
							</span>
						</span>
						<bdi className={styles['name']}>{props.pendingName}</bdi>
					</span>
					<span className={styles['line2']}>
						<span className={styles['lineText']}>
							<WorkspaceProgressText progress={props.progress} />
						</span>
					</span>
				</div>
			</li>
		);
	}
	const {
		active,
		activateWorkspace,
		agentOverview,
		agentMenu,
		rowEnd,
		machineMenu,
		fileBarMenu,
		deleteWorkspace,
		dragging,
		icons,
		location,
		menuFocus,
		messages,
		acknowledgeAgentCompletion,
		menuHandlers,
		navigateAgent,
		onPointerDown,
		setWorkspaceProject,
		showWorkspaceProjectCreation,
		showWorkspaceRename,
		startWork,
		state,
		toggleMainAgentRow,
		toggleWorkspaceAgents,
		workspace,
		machineMark,
		machineMarks,
	} = props;
	const expanded = agentOverview?.expanded ?? false;
	// Every Workspace with Agent rows folds them.
	const foldable = agentOverview !== undefined;
	const folded = foldable && !expanded;
	// Folded, the third line names the one main Agent row where it has no sub-Agents, and otherwise
	// lists the main rows' states.
	const onlyRow = agentOverview?.mainRows.length === 1 ? agentOverview.mainRows[0] : undefined;
	const mainLineRow = folded && onlyRow?.subRows.length === 0 ? onlyRow : undefined;
	// Main Agent rows without sub-Agents share one status line.
	const singleStatusLine =
		folded && agentOverview.mainRows.every((row) => row.subRows.length === 0);
	// A held Workspace tucks away its rows until the drag ends.
	const agentsShown = foldable && expanded && !dragging;
	// A current Workspace leaves the current fill to the current row beneath it while that row shows.
	const currentAgentBelow = active && agentsShown && agentOverview.currentRowShown;
	const navigateTerminal = (presentationId: TerminalPresentationId, terminal: boolean) =>
		navigateAgent({
			presentationId,
			...(terminal ? { terminal: true } : {}),
			workspaceId: workspace.id,
		});
	// A row whose directory just moved keeps its old name until its new location settles.
	const name = location?.heldName ?? workspace.name;
	const startTarget = { id: workspace.id, name };
	const agentsUnavailable = agentMenu?.unavailable(workspace.id);
	const line =
		location === undefined || location.line === null
			? null
			: workbenchWorkspaceLineUnderName(location.line, name);
	const disconnected = machineMark?.disconnected === true;
	const disconnectedWord =
		machineMark?.blocked === true
			? messages.workspaceMachineBlocked
			: messages.workspaceMachineDisconnected;
	// Another machine shows in the row unless the person hides it, and then once it is disconnected.
	const machineShown = machineMark !== null && rowEnd.workspaceMachine;
	let lead: WorkspaceLead = 'folder';
	if (disconnected) lead = 'disconnected';
	else if (machineShown) lead = 'machine';
	// A Workspace's own icon leads its name, on another machine too, whose name the row's card says;
	// only the disconnect sign still takes the icon's place.
	const icon = lead === 'disconnected' ? null : workspaceIconView(icons?.choices, workspace, name);
	const iconChanged = icons?.choices.workspaces[workspace.id] !== undefined;
	const choosingIcon =
		icons?.choosing?.kind === 'workspace' && icons.choosing.workspaceId === workspace.id;
	const worktrees = startWork.own(workspace.id);
	const readAhead = (): void => startWork.prefetch({ workspaceId: workspace.id });
	// A Workspace Git lists as a linked worktree stays with its repository.
	const machineEntry = machineMenu?.submenu(startTarget, worktrees.linked);
	const menuEntries: readonly WorkbenchActionMenuEntry[] = [
		// The File Bar's items lead in a group of their own, as VS Code's navigation group leads.
		...(fileBarMenu === undefined
			? []
			: [...fileBarMenu.entries(workspace.id, startWork.inGit(workspace.id)), FILE_BAR_SEPARATOR]),
		...(agentMenu === undefined ? [] : [agentMenu.submenu(workspace.id)]),
		...startWork.workspace(workspace.id),
		{ id: 'start-work-separator', kind: 'separator' },
		workspaceMoveToProjectMenu({
			icons: icons?.choices,
			messages,
			setWorkspaceProject,
			showWorkspaceProjectCreation,
			state,
			workspace,
		}),
		...(machineEntry === undefined ? [] : [machineEntry]),
		{
			icon: 'edit',
			id: 'rename-workspace',
			kind: 'command',
			label: messages.workspaceMenuRename,
			onSelect: () => showWorkspaceRename(workspace.id),
		},
		...(icons === undefined
			? []
			: [
					{
						icon: 'icon-tile' as const,
						id: 'workspace-icon',
						kind: 'command' as const,
						label: messages.iconMenu,
						onSelect: () => icons.showChooser({ kind: 'workspace', workspaceId: workspace.id }),
					},
					// A changed icon can return to what a Workspace shows by itself.
					...(iconChanged
						? [
								{
									icon: 'discard' as const,
									id: 'workspace-icon-reset',
									kind: 'command' as const,
									label: messages.iconMenuReset,
									onSelect: () => icons.reset({ kind: 'workspace', workspaceId: workspace.id }),
								},
							]
						: []),
				]),
		{ id: 'close-workspace-separator', kind: 'separator' },
		{
			destructive: true,
			icon: 'close',
			id: 'close-workspace',
			kind: 'command',
			label: messages.workspaceMenuClose,
			onSelect: () => deleteWorkspace(workspace.id),
		},
		// Discovery only ever appends this row, so no row above it moves.
		...(worktrees.removal === null ? [] : [worktrees.removal]),
	];
	// A press anywhere on the row selects the Workspace; its chevron and tools act on their own, and
	// portaled menus and tooltips sit outside the row.
	const activate = (event: MouseEvent<HTMLDivElement>) => {
		if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return;
		const control = event.target.closest('button');
		if (control !== null && !control.hasAttribute('data-sidebar-nav')) return;
		activateWorkspace(workspace.id, event.detail > 0 ? 'pointer' : 'other');
	};
	return (
		<li
			className={styles['workspace']}
			data-dragging={dragging || undefined}
			data-drag-entry='workspace'
			data-drag-id={workspace.id}
			data-workspace-id={workspace.id}
		>
			<div className={styles['head']}>
				<ContextMenu
					onOpenChange={(open, details) => {
						if (open) {
							startWork.refresh({ workspaceId: workspace.id });
							agentMenu?.opens(workspace.id);
						}
						menuFocus.onOpenChange(workspace.id, open, details);
					}}
				>
					<ContextMenuTrigger
						render={
							<div
								className={styles['row']}
								data-choosing-icon={choosingIcon || undefined}
								data-current={(active && !currentAgentBelow) || undefined}
								data-current-agent-below={currentAgentBelow || undefined}
								data-disconnected={disconnected || undefined}
								data-machine-mark-host=''
								data-navigation-icon-row=''
								data-navigation-reorder-row='true'
								data-workspace-row={workspace.id}
								onClick={activate}
								onContextMenuCapture={suppressDuplicateNavigationContextMenu}
								onKeyDown={(event) =>
									handleNavigationRowKeyDown(event, () => showWorkspaceRename(workspace.id))
								}
								onFocus={readAhead}
								onPointerDown={onPointerDown}
								onPointerEnter={readAhead}
							/>
						}
					>
						<button
							aria-current={active ? 'page' : undefined}
							aria-keyshortcuts={navigationRowAriaKeyShortcuts}
							aria-label={[
								name,
								machineMark === null ? null : `@${machineMark.name}`,
								line,
								disconnected ? disconnectedWord : location?.changesLabel,
								agentOverview === undefined
									? null
									: workspaceAgentSummary(agentOverview, mainLineRow),
							]
								.filter((part) => typeof part === 'string')
								.join('. ')}
							className={styles['rowMain']}
							data-sidebar-nav='workspace'
							data-slot='workbench-sidebar-workspace'
							tabIndex={-1}
							type='button'
						/>
						<span className={styles['line1']}>
							<span className={styles['lead']} data-lead={lead}>
								<span className={styles['leadIcon']}>
									{props.progress === undefined ? null : (
										<span className={styles['spinner']}>
											<ProductIcon name='loading' />
										</span>
									)}
									{props.progress === undefined && icon !== null ? (
										<NavigationIcon view={icon} />
									) : null}
									{props.progress === undefined && icon === null ? (
										<ProductIcon name={leadIcon(lead, expanded)} />
									) : null}
								</span>
								{!foldable || dragging ? null : (
									<button
										aria-expanded={expanded}
										aria-label={expanded ? agentOverview.collapseLabel : agentOverview.expandLabel}
										className={styles['chevron']}
										data-navigation-reorder-excluded='true'
										data-sidebar-fold=''
										tabIndex={-1}
										type='button'
										onClick={() => toggleWorkspaceAgents(workspace.id)}
									>
										<span className={styles['chevronIcon']} data-open={expanded || undefined}>
											<ProductIcon name='chevron-right' size='disclosure' />
										</span>
									</button>
								)}
							</span>
							<span className={styles['name']}>{name}</span>
							<span className={styles['end']}>
								<span className={styles['tools']}>
									{agentMenu !== undefined && agentsUnavailable !== undefined ? (
										// Dimmed, it says why no Agent starts here and opens nothing.
										<Tooltip>
											<TooltipTrigger
												render={
													<button
														aria-disabled
														aria-label={`${agentMenu.label}: ${name}`}
														className={styles['tool']}
														data-navigation-reorder-excluded='true'
														data-workspace-agent-launch=''
														tabIndex={-1}
														type='button'
													/>
												}
											>
												<ProductIcon name='agent' />
											</TooltipTrigger>
											<TooltipContent side='bottom'>{agentsUnavailable}</TooltipContent>
										</Tooltip>
									) : null}
									{agentMenu !== undefined && agentsUnavailable === undefined ? (
										<Tooltip>
											<WorkbenchSidebarDropdownMenu
												onOpenChange={(open) => {
													if (open) agentMenu.opens(workspace.id);
												}}
												entries={() => agentMenu.entries(workspace.id)}
												trigger={
													<TooltipTrigger
														render={
															<button
																aria-label={`${agentMenu.label}: ${name}`}
																className={styles['tool']}
																data-navigation-reorder-excluded='true'
																data-workspace-agent-launch=''
																tabIndex={-1}
																type='button'
															/>
														}
													/>
												}
												triggerContent={<ProductIcon name='agent' />}
											/>
											<TooltipContent side='bottom'>{agentMenu.label}</TooltipContent>
										</Tooltip>
									) : null}
									<Tooltip>
										<WorkbenchSidebarDropdownMenu
											onOpenChange={(open) => {
												if (!open) return;
												startWork.refresh({ workspaceId: workspace.id });
												agentMenu?.opens(workspace.id);
											}}
											entries={menuEntries}
											trigger={
												<TooltipTrigger
													render={
														<button
															aria-label={`${messages.workspaceOptions}: ${name}`}
															aria-keyshortcuts={navigationMenuAriaKeyShortcuts}
															className={styles['tool']}
															data-navigation-menu-trigger='true'
															data-navigation-reorder-excluded='true'
															tabIndex={-1}
															type='button'
														/>
													}
												/>
											}
											triggerContent={<ProductIcon name='ellipsis' />}
										/>
										<TooltipContent side='bottom'>{messages.workspaceOptions}</TooltipContent>
									</Tooltip>
									<Tooltip>
										<TooltipTrigger
											render={
												<button
													aria-label={`${messages.workspaceMenuClose}: ${name}`}
													className={styles['tool']}
													data-danger=''
													data-navigation-reorder-excluded='true'
													tabIndex={-1}
													type='button'
													onClick={() => deleteWorkspace(workspace.id)}
												/>
											}
										>
											<ProductIcon name='close' />
										</TooltipTrigger>
										<TooltipContent side='bottom'>{messages.closeWorkspace}</TooltipContent>
									</Tooltip>
								</span>
							</span>
						</span>
						<span className={styles['line2']}>
							{(props.progress ?? line) === null ? null : (
								<span
									className={styles['lineText']}
									role={props.progress === undefined ? undefined : 'status'}
								>
									{props.progress === undefined ? (
										line
									) : (
										<WorkspaceProgressText progress={props.progress} />
									)}
								</span>
							)}
							{disconnected ? (
								<span className={styles['disconnected']}>{disconnectedWord}</span>
							) : null}
							{machineShown && !disconnected ? (
								<span className={styles['machine']}>
									<WorkbenchMachineMarkText
										besideGlyph
										folds={!active}
										lineEnd
										mark={machineMark}
									/>
								</span>
							) : null}
						</span>
						{folded ? (
							// Folded Agents are no targets: a press on them is a press on the row, whose
							// accessible name says what they show.
							<span
								aria-hidden='true'
								className={styles['line3']}
								data-agent-status={mainLineRow === undefined ? '' : undefined}
							>
								{mainLineRow === undefined ? null : (
									<WorkspaceMainAgentLine
										// The line above names the Workspace's machine already where the rows show it.
										machine={sidebarRowMachine(machineMarks, [
											machineMarks?.agents[mainLineRow.main.presentationId],
											machineShown ? undefined : (machineMark ?? undefined),
										])}
										row={mainLineRow}
										rowEnd={rowEnd}
									/>
								)}
								{mainLineRow === undefined && singleStatusLine ? (
									<WorkspaceAgentStatusLine
										glyphs={agentOverview.mainRows.map((row) => row.mainGlyph)}
									/>
								) : null}
								{singleStatusLine ? null : (
									<span className={styles['statusLines']}>
										{agentOverview.mainRows.map((row) => (
											<WorkspaceAgentStatusLine
												key={row.panelId}
												glyphs={row.subGlyphs}
												main={row.mainGlyph}
											/>
										))}
									</span>
								)}
							</span>
						) : null}
					</ContextMenuTrigger>
					<WorkbenchActionContextMenuContent
						entries={menuEntries}
						finalFocus={(closeType) => menuFocus.finalFocus(workspace.id, closeType)}
					/>
				</ContextMenu>
			</div>
			{/* A held Workspace moves as its row alone; its Agent rows return where it lands. */}
			{agentsShown && (
				<WorkspaceAgentList
					acknowledgeAgentCompletion={acknowledgeAgentCompletion}
					machineMarks={machineMarks}
					menuHandlers={menuHandlers}
					messages={messages}
					navigate={navigateTerminal}
					overview={agentOverview}
					rowEnd={rowEnd}
					toggleMainAgentRow={toggleMainAgentRow}
				/>
			)}
		</li>
	);
}
