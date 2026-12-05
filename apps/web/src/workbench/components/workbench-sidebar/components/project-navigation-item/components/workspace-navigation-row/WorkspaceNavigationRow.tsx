import {
	ContextMenu,
	ContextMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type {
	ProjectWorkspaceState,
	WorkbenchWorkspace,
} from '../../../../../../../project-workspace';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { WorkbenchAgentNavigationInput } from '../../../../../../model/project-workbench-agent-overview';
import type { WorkbenchTerminalLocationActivationOrigin } from '../../../../../../model/workbench-terminal-location-activation';
import type { WorkbenchActionMenuEntry } from '../../../../../../types/workbench-action-menu';
import type { WorkbenchWorkspaceAgentOverviewView } from '../../../../../../types/workbench-agent-overview';
import { workbenchWorkspaceLineBesideName } from '../../../../../../utils/workbench-workspace-location-line';
import { WorkbenchActionContextMenuContent } from '../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import type { WorkbenchSidebarWorkspaceLocation } from '../../../../hooks/useWorkbenchSidebarWorkspaceLocations';
import type { WorkspaceAgentMenu } from '../../../../hooks/useWorkspaceAgentMenu';
import type { WorkspaceWorktreeMenu } from '../../../../hooks/useWorkspaceWorktrees';
import type {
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
import {
	buildWorkbenchAgentRowMenu,
	type WorkbenchAgentRowMenuHandlers,
	workbenchAgentRowMachineEntry,
	workbenchAgentRowMenuSubject,
} from '../../../../../../utils/workbench-agent-row-menu';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import styles from './WorkspaceNavigationRow.module.css';

/** Clears the second line, so a cut name's tooltip opens below the whole row. */
const NAME_TOOLTIP_OFFSET = 20;
/** Ends the File Bar's group at the head of the menu. */
const FILE_BAR_SEPARATOR: WorkbenchActionMenuEntry = {
	id: 'file-bar-separator',
	kind: 'separator',
};

/**
 * A Workspace's Agents in words. Folded, the row speaks for its hidden rows: every state its second
 * line shows, and their unread marker. In simple mode the row speaks for its main Agent row.
 */
function workspaceAgentSummary(overview: WorkbenchWorkspaceAgentOverviewView): string {
	const simpleRow = overview.simple ? overview.mainRows[0] : undefined;
	if (simpleRow !== undefined) return simpleRow.accessibleLabel;
	if (overview.expanded) {
		return `${overview.countLabel}. ${overview.agentLabel}: ${overview.status.status}`;
	}
	const unread = overview.unreadLabel === undefined ? '' : ` · ${overview.unreadLabel}`;
	return `${overview.countLabel}. ${overview.agentLabel}: ${overview.foldedStatusLabel}${unread}`;
}

interface WorkspaceNavigationRowProps {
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
	/**
	 * The mark that follows the name: the Workspace's own machine once the Session has saved one.
	 */
	readonly machineMark: WorkbenchMachineMark | null;
	readonly location: WorkbenchSidebarWorkspaceLocation | undefined;
	readonly menuFocus: ProjectNavigationMenuFocus;
	readonly messages: WorkbenchProjectNavigationMessages;
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	readonly acknowledgeAgentCompletion?:
		| ((presentationId: TerminalPresentationId) => void)
		| undefined;
	readonly menuHandlers: WorkbenchAgentRowMenuHandlers;
	readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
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
 * One Workspace: a folder, open while its Agent rows show, then the name, and beneath it the branch
 * or folder, or folded, its main Agent rows' status lines: one per row, or all their glyphs on one
 * line where none has sub-Agents. Under the pointer or focus a Workspace with Agents shows its fold
 * chevron in the folder's place. Folded with exactly one main Agent row, as it starts, it is in
 * simple mode: the branch or folder moves after the name, the second line names the main terminal,
 * or lists its glyph and its sub-Agents', a click opens the main terminal, and a double-click while
 * its Agent's turn is finished marks that turn as seen. The end area is reserved at all times, so
 * the name truncates at one width; it holds ↑↓ and the unread dot at rest, and ⋯ and × under the
 * pointer or focus. Where Change machine is offered, a press on the Workspace's machine mark opens
 * its Change machine list beneath it, and one on the main terminal's mark that terminal's.
 */
export function WorkspaceNavigationRow({
	active,
	activateWorkspace,
	agentOverview,
	agentMenu,
	agentMarks,
	machineMenu,
	fileBarMenu,
	deleteWorkspace,
	dragging,
	location,
	menuFocus,
	messages,
	acknowledgeAgentCompletion,
	menuHandlers,
	navigateAgent,
	onPointerDown,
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
}: WorkspaceNavigationRowProps): ReactNode {
	const expanded = agentOverview?.expanded ?? false;
	// Every Workspace with Agent rows folds them.
	const foldable = agentOverview !== undefined;
	// Folded with one main Agent row, the Workspace row stands for that row.
	const simpleRow = agentOverview?.simple === true ? agentOverview.mainRows[0] : undefined;
	const simpleAgent = simpleRow?.main.kind === 'agent' ? simpleRow.main : undefined;
	// A folded Workspace's second line lists its rows' states in place of its location, or names its
	// one main terminal where that has no sub-Agents, and its end area repeats their unread marker
	// while the rows are hidden.
	const folded = foldable && !expanded;
	const mainLineRow = simpleRow?.subRows.length === 0 ? simpleRow : undefined;
	// Main Agent rows without sub-Agents share one status line.
	const singleStatusLine =
		folded && agentOverview.mainRows.every((row) => row.subRows.length === 0);
	// A held Workspace tucks away its rows until the drag ends.
	const agentsShown = foldable && expanded && !dragging;
	// A current Workspace leaves the current fill to the current row beneath it while that row shows.
	const currentAgentBelow = active && agentsShown && agentOverview.currentRowShown;
	const unread = agentOverview?.unreadLabel !== undefined && folded;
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
	// A branch that repeats the name, as a worktree named after its branch does, gives way to the
	// folder, as in the TUI.
	const line = workbenchWorkspaceLineBesideName(location, name);
	const ahead = location?.ahead ?? 0;
	const behind = location?.behind ?? 0;
	// A Workspace Git lists as a linked worktree stays with its repository.
	const machineEntry = machineMenu?.submenu(startTarget, worktrees.removal.length > 0);
	// Only where Change machine is offered does the mark open the list; elsewhere it only names the
	// machine.
	const markMenu = menuHandlers.machineMenu === undefined ? undefined : machineEntry;
	const menuEntries: readonly WorkbenchActionMenuEntry[] = [
		// The File Bar's items lead in a group of their own, as VS Code's navigation group leads.
		...(fileBarMenu === undefined
			? []
			: [...fileBarMenu.entries(workspace.id), FILE_BAR_SEPARATOR]),
		...(agentMenu === undefined ? [] : [agentMenu.submenu(startTarget)]),
		workspaceMoveToProjectMenu({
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
		...worktrees.section,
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
		...worktrees.removal,
	];
	// The whole row opens the Workspace; its chevron and tools act on their own, and portaled menus
	// and tooltips sit outside the row.
	const pressesRow = (event: MouseEvent<HTMLDivElement>) => {
		if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target)) {
			return false;
		}
		const control = event.target.closest('button');
		return control === null || control.hasAttribute('data-sidebar-nav');
	};
	const activate = (event: MouseEvent<HTMLDivElement>) => {
		if (!pressesRow(event)) return;
		// In simple mode the Workspace row stands for its main terminal.
		if (simpleRow !== undefined) {
			navigateTerminal(simpleRow.main.presentationId, simpleRow.main.kind === 'terminal');
			return;
		}
		activateWorkspace(workspace.id, event.detail > 0 ? 'pointer' : 'other');
	};
	// As on its Agent's own row, a double-click marks a finished turn as seen.
	const acknowledge = (event: MouseEvent<HTMLDivElement>) => {
		if (simpleAgent?.finished === true && pressesRow(event)) {
			acknowledgeAgentCompletion?.(simpleAgent.presentationId);
		}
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
								className={styles['row']}
								data-agent-launch={agentMenu === undefined ? undefined : ''}
								data-current={(active && !currentAgentBelow) || undefined}
								data-current-agent-below={currentAgentBelow || undefined}
								data-navigation-reorder-row='true'
								onClick={activate}
								onContextMenuCapture={suppressDuplicateNavigationContextMenu}
								onDoubleClick={acknowledge}
								onKeyDown={(event) =>
									handleNavigationRowKeyDown(event, () => showWorkspaceRename(workspace.id))
								}
								onPointerDown={onPointerDown}
							/>
						}
					>
						<button
							aria-current={active ? 'page' : undefined}
							aria-keyshortcuts={navigationRowAriaKeyShortcuts}
							aria-label={[
								name,
								folded && simpleRow === undefined ? null : line,
								location?.divergenceLabel,
								agentOverview === undefined ? null : workspaceAgentSummary(agentOverview),
							]
								.filter((part) => typeof part === 'string')
								.join('. ')}
							className={styles['rowMain']}
							data-sidebar-nav='workspace'
							data-workspace-simple={simpleRow === undefined ? undefined : ''}
							data-slot='workbench-sidebar-workspace'
							tabIndex={-1}
							type='button'
						/>
						<span className={styles['line1']}>
							<span className={styles['lead']}>
								<span className={styles['folder']}>
									<ProductIcon name={expanded ? 'folder-opened' : 'folder'} />
								</span>
								{!foldable || dragging ? null : (
									<Tooltip>
										<TooltipTrigger
											render={
												<button
													aria-expanded={expanded}
													data-sidebar-fold=''
													aria-label={
														expanded ? agentOverview.collapseLabel : agentOverview.expandLabel
													}
													className={styles['chevron']}
													data-navigation-reorder-excluded='true'
													tabIndex={-1}
													type='button'
													onClick={() => toggleWorkspaceAgents(workspace.id)}
												/>
											}
										>
											<span className={styles['chevronIcon']} data-open={expanded || undefined}>
												<ProductIcon name='chevron-right' size='disclosure' />
											</span>
										</TooltipTrigger>
										<TooltipContent side='bottom'>
											{expanded ? agentOverview.collapseLabel : agentOverview.expandLabel}
										</TooltipContent>
									</Tooltip>
								)}
							</span>
							<SidebarTruncationTooltip
								content={name}
								render={<span className={styles['name']} />}
								sideOffset={NAME_TOOLTIP_OFFSET}
							>
								{name}
							</SidebarTruncationTooltip>
							{simpleRow !== undefined && line !== null ? (
								<Tooltip disabled={(location?.directory ?? null) === null}>
									<TooltipTrigger render={<span className={styles['nameLocation']} />}>
										{line}
									</TooltipTrigger>
									<TooltipContent align='start' side='bottom'>
										{location?.directory}
									</TooltipContent>
								</Tooltip>
							) : null}
							{machineMark === null ? null : (
								<WorkbenchMachineMarkText besideGlyph mark={machineMark} menu={markMenu} />
							)}
						</span>
						<span className={styles['line2']} data-agent-status={folded ? '' : undefined}>
							{folded && mainLineRow === undefined && singleStatusLine ? (
								<WorkspaceAgentStatusLine
									glyphs={agentOverview.mainRows.map((row) => row.mainGlyph)}
									navigate={(glyph) =>
										navigateTerminal(glyph.presentationId, glyph.kind === 'terminal')
									}
								/>
							) : null}
							{folded && !singleStatusLine ? (
								<span className={styles['statusLines']}>
									{agentOverview.mainRows.map((row) => (
										<WorkspaceAgentStatusLine
											key={row.panelId}
											glyphs={row.subGlyphs}
											main={row.mainGlyph}
											navigate={(glyph) =>
												navigateTerminal(glyph.presentationId, glyph.kind === 'terminal')
											}
										/>
									))}
								</span>
							) : null}
							{mainLineRow === undefined ? null : (
								<WorkspaceMainAgentLine
									mark={agentMarks?.[mainLineRow.main.presentationId]}
									markMenu={workbenchAgentRowMachineEntry(
										workbenchAgentRowMenuSubject(mainLineRow.main),
										menuHandlers.machineMenu,
									)}
									menuEntries={buildWorkbenchAgentRowMenu(
										workbenchAgentRowMenuSubject(mainLineRow.main),
										messages,
										menuHandlers,
									)}
									row={mainLineRow}
								/>
							)}
							{!folded && line !== null ? (
								<Tooltip disabled={(location?.directory ?? null) === null}>
									<TooltipTrigger render={<span className={styles['lineText']} />}>
										{line}
									</TooltipTrigger>
									<TooltipContent align='start' side='bottom'>
										{location?.directory}
									</TooltipContent>
								</Tooltip>
							) : null}
						</span>
						{ahead > 0 || behind > 0 || unread ? (
							// Commits to push read as success and commits to pull as a caution, as in common Git
							// tools; the arrows tell them apart without color.
							<span aria-hidden='true' className={styles['endInfo']}>
								{ahead > 0 ? <span className={styles['ahead']}>↑{ahead}</span> : null}
								{behind > 0 ? <span className={styles['behind']}>↓{behind}</span> : null}
								{unread ? <span className={styles['dot']} /> : null}
							</span>
						) : null}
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
