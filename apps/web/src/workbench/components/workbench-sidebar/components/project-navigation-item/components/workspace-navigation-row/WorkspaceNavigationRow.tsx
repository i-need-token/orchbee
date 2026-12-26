import {
	ContextMenu,
	ContextMenuTrigger,
	ProductIcon,
	type ProductIconName,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import { NavigationIcon } from '../../../../../../../navigation-icon';
import type {
	ProjectWorkspaceState,
	WorkbenchWorkspace,
} from '../../../../../../../project-workspace';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { WorkbenchAgentNavigationInput } from '../../../../../../model/project-workbench-agent-overview';
import { workspaceIconView } from '../../../../../../model/workbench-navigation-icon-views';
import type { WorkbenchTerminalLocationActivationOrigin } from '../../../../../../model/workbench-terminal-location-activation';
import type { WorkbenchActionMenuEntry } from '../../../../../../types/workbench-action-menu';
import type {
	WorkbenchMainAgentRowView,
	WorkbenchWorkspaceAgentOverviewView,
} from '../../../../../../types/workbench-agent-overview';
import type {
	WorkbenchMachineMark,
	WorkbenchWorkspaceMachineMark,
} from '../../../../../../types/workbench-other-machines';
import type { WorkbenchAgentRowMenuHandlers } from '../../../../../../utils/workbench-agent-row-menu';
import { WorkbenchActionContextMenuContent } from '../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import type { WorkbenchSidebarWorkspaceLocation } from '../../../../hooks/useWorkbenchSidebarWorkspaceLocations';
import type { WorkspaceAgentMenu } from '../../../../hooks/useWorkspaceAgentMenu';
import type { WorkspaceWorktreeMenu } from '../../../../hooks/useWorkspaceWorktrees';
import type {
	SidebarNavigationIcons,
	WorkbenchProjectNavigationMessages,
	WorkspaceFileBarMenu,
	WorkspaceMachineMenu,
} from '../../../../types/workbench-sidebar-types';
import { SidebarTruncationTooltip } from '../../../sidebar-truncation-tooltip/SidebarTruncationTooltip';
import { WorkbenchSidebarDropdownMenu } from '../../../workbench-sidebar-dropdown-menu/WorkbenchSidebarDropdownMenu';
import type { ProjectNavigationMenuFocus } from '../../hooks/useProjectNavigationMenuFocus';
import {
	navigationMenuAriaKeyShortcuts,
	navigationRowAriaKeyShortcuts,
} from '../../utils/navigation-menu-shortcuts';
import {
	handleNavigationRowKeyDown,
	suppressDuplicateNavigationContextMenu,
} from '../../utils/navigation-row-menu';
import { workspaceMoveToProjectMenu } from '../../utils/workspaceMoveToProjectMenu';
import { WorkspaceAgentLaunchMenu } from '../workspace-agent-launch-menu/WorkspaceAgentLaunchMenu';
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

/** The nonzero counts of lines added and removed by uncommitted changes. */
function WorkspaceChanges({
	location,
}: {
	readonly location: WorkbenchSidebarWorkspaceLocation | undefined;
}): ReactNode {
	const { added = 0, removed = 0 } = location ?? {};
	if (added === 0 && removed === 0) return null;
	// The signs distinguish additions and deletions without color, and the row's accessible name
	// says the counts in words.
	return (
		<span aria-hidden='true' className={styles['changes']}>
			{added > 0 ? <span className={styles['added']}>+{added}</span> : null}
			{removed > 0 ? <span className={styles['removed']}>−{removed}</span> : null}
		</span>
	);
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
	/** The machine each Agent row names after its title, by Presentation ID, where one does. */
	readonly agentMarks: Readonly<Record<string, WorkbenchMachineMark>> | undefined;
	/** Change machine, where the window holds other machines' Sessions. */
	readonly machineMenu?: WorkspaceMachineMenu | undefined;
	/** Reveal in File Bar and View Changes, where the window offers them. */
	readonly fileBarMenu?: WorkspaceFileBarMenu | undefined;
	readonly deleteWorkspace: (workspaceId: string) => void;
	/** Held by a drag: it stands where it would land, its disclosure and Agent rows tucked away. */
	readonly dragging: boolean;
	/** The icons of Projects and Workspaces, where the Session keeps what people choose for them. */
	readonly icons: SidebarNavigationIcons | undefined;
	/** The machine the Workspace runs on where it is another than this computer; line 1 ends with it. */
	readonly machineMark: WorkbenchWorkspaceMachineMark | null;
	readonly location: WorkbenchSidebarWorkspaceLocation | undefined;
	readonly menuFocus: ProjectNavigationMenuFocus;
	readonly messages: WorkbenchProjectNavigationMessages;
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	readonly acknowledgeAgentCompletion?:
		| ((presentationId: TerminalPresentationId) => void)
		| undefined;
	readonly menuHandlers: WorkbenchAgentRowMenuHandlers;
	readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
	/** Reads the Workspace's repository ahead of its menu as the pointer or focus comes to the row. */
	readonly prefetchWorktrees: (workspaceId: string) => void;
	readonly refreshWorktrees: (workspaceId: string) => void;
	readonly setWorkspaceProject: (workspaceId: string, projectId: string | null) => void;
	readonly showWorkspaceProjectCreation: (workspaceId: string) => void;
	readonly showWorkspaceRename: (workspaceId: string) => void;
	readonly state: ProjectWorkspaceState;
	readonly toggleMainAgentRow: (panelId: string) => void;
	readonly toggleWorkspaceAgents: (workspaceId: string) => void;
	readonly workspace: WorkbenchWorkspace;
	readonly worktrees: WorkspaceWorktreeMenu;
}

/**
 * One Workspace in two lines, and a third while its Agents are folded. Line 1 leads with a folder,
 * open while the Agent rows show, or on another machine than this computer with a server in that
 * machine's color, which a disconnect sign in the warning color replaces while the machine is
 * disconnected; under the pointer or focus a Workspace with Agents shows its fold chevron there.
 * A Workspace's own icon leads in place of the folder and of the other machine's sign, which the
 * end of the line names anyway: the letters of its name in a color of its own while it is in a
 * Project, and whatever a person chose for it anywhere.
 * The name follows, and another machine's name ends the line; under the pointer or focus the row
 * tools take its place, in room kept for the wider of the two, so the name keeps its width. Line 2
 * names the branch, else the folder, and ends with the uncommitted line counts. On a disconnected
 * machine the counts give way to a warning, Blocked while an Orchbee running as administrator keeps
 * the machine connections, and the row dims. For folded Agents, line 3 shows the main Agent's glyph
 * and title or the main Agents' status lines. The fold chevron and tools act on their own. A press
 * elsewhere selects the Workspace, and a right-click anywhere opens its menu.
 */
export function WorkspaceNavigationRow(
	props:
		| WorkspaceNavigationRowProps
		| { readonly pendingName: string; readonly progress: WorkspaceRowProgress },
): ReactNode {
	// The tooltip of a cut name opens under the whole row, clear of its lower lines.
	const rowReference = useRef<HTMLDivElement>(null);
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
		agentMarks,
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
		prefetchWorktrees,
		refreshWorktrees,
		setWorkspaceProject,
		showWorkspaceProjectCreation,
		showWorkspaceRename,
		state,
		toggleMainAgentRow,
		toggleWorkspaceAgents,
		workspace,
		worktrees,
		machineMark,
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
	const line = location?.line?.text ?? null;
	const disconnected = machineMark?.disconnected === true;
	const disconnectedWord =
		machineMark?.blocked === true
			? messages.workspaceMachineBlocked
			: messages.workspaceMachineDisconnected;
	let lead: WorkspaceLead = 'folder';
	if (machineMark !== null) lead = disconnected ? 'disconnected' : 'machine';
	// A Workspace's own icon leads its name; the line's end already names another machine, and only
	// its disconnect sign still takes the icon's place.
	const icon = lead === 'disconnected' ? null : workspaceIconView(icons?.choices, workspace, name);
	const iconChanged = icons?.choices.workspaces[workspace.id] !== undefined;
	const choosingIcon =
		icons?.choosing?.kind === 'workspace' && icons.choosing.workspaceId === workspace.id;
	// A Workspace Git lists as a linked worktree stays with its repository.
	const machineEntry = machineMenu?.submenu(startTarget, worktrees.linked);
	const menuEntries: readonly WorkbenchActionMenuEntry[] = [
		// The File Bar's items lead in a group of their own, as VS Code's navigation group leads.
		...(fileBarMenu === undefined
			? []
			: [...fileBarMenu.entries(workspace.id), FILE_BAR_SEPARATOR]),
		...(agentMenu === undefined ? [] : [agentMenu.submenu(startTarget)]),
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
		...(worktrees.entry === null ? [] : [worktrees.entry]),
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
							refreshWorktrees(workspace.id);
							agentMenu?.refresh();
						}
						menuFocus.onOpenChange(workspace.id, open, details);
					}}
				>
					<ContextMenuTrigger
						render={
							<div
								ref={rowReference}
								className={styles['row']}
								data-choosing-icon={choosingIcon || undefined}
								data-current={(active && !currentAgentBelow) || undefined}
								data-current-agent-below={currentAgentBelow || undefined}
								data-disconnected={disconnected || undefined}
								data-machine-mark-host=''
								data-navigation-icon-row=''
								data-navigation-reorder-row='true'
								onClick={activate}
								onContextMenuCapture={suppressDuplicateNavigationContextMenu}
								onKeyDown={(event) =>
									handleNavigationRowKeyDown(event, () => showWorkspaceRename(workspace.id))
								}
								onFocus={() => prefetchWorktrees(workspace.id)}
								onPointerDown={onPointerDown}
								onPointerEnter={() => prefetchWorktrees(workspace.id)}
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
							<SidebarTruncationTooltip
								clears={rowReference}
								content={name}
								render={<span className={styles['name']} />}
							>
								{name}
							</SidebarTruncationTooltip>
							<span className={styles['end']}>
								{machineMark === null ? null : (
									<WorkbenchMachineMarkText besideGlyph lineEnd mark={machineMark} />
								)}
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
												<ProductIcon name='add' />
											</TooltipTrigger>
											<TooltipContent side='bottom'>{agentsUnavailable}</TooltipContent>
										</Tooltip>
									) : null}
									{agentMenu !== undefined && agentsUnavailable === undefined ? (
										<Tooltip>
											<WorkspaceAgentLaunchMenu
												menu={agentMenu}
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
												triggerContent={<ProductIcon name='add' />}
												workspace={startTarget}
											/>
											<TooltipContent side='bottom'>{agentMenu.label}</TooltipContent>
										</Tooltip>
									) : null}
									<Tooltip>
										<WorkbenchSidebarDropdownMenu
											onOpenChange={(open) => {
												if (!open) return;
												refreshWorktrees(workspace.id);
												agentMenu?.refresh();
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
							) : (
								<WorkspaceChanges location={location} />
							)}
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
										mark={agentMarks?.[mainLineRow.main.presentationId]}
										row={mainLineRow}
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
					marks={agentMarks}
					menuHandlers={menuHandlers}
					messages={messages}
					navigate={navigateTerminal}
					overview={agentOverview}
					toggleMainAgentRow={toggleMainAgentRow}
				/>
			)}
		</li>
	);
}
