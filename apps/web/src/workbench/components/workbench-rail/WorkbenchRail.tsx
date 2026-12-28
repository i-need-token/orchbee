import { useMemoizedFn } from '@orchbee/foundation/react';
import { processesPageMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ContextMenu, ContextMenuTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import { NavigationIcon } from '../../../navigation-icon';
import { WORKBENCH_ACTION_IDS } from '../../actions/workbench-action-ids';
import type { WorkbenchClientUpdateView } from '../../hooks/useWorkbenchClientUpdate';
import { projectTileIconView } from '../../model/workbench-navigation-icon-views';
import type { WorkbenchProjectAgentsView } from '../../types/workbench-agent-overview';
import type { WorkbenchUpdatedVersion } from '../../types/workbench-updated-version';
import { ignorePortaledMenuRequest } from '../../utils/ignorePortaledMenuRequest';
import { matchesNavigationMenuShortcut } from '../../utils/navigation-menu-shortcuts';
import { ProjectRenameDialog } from '../project-rename-dialog/ProjectRenameDialog';
import { WorkbenchActionContextMenuContent } from '../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { RailDoor } from './components/rail-door/RailDoor';
import { RailMark } from './components/rail-mark/RailMark';
import { RailProjectCard } from './components/rail-project-card/RailProjectCard';
import { RailProjectIconChooser } from './components/rail-project-icon-chooser/RailProjectIconChooser';
import { RailScopeButton } from './components/rail-scope-button/RailScopeButton';
import { RailUpdateSign } from './components/rail-update-sign/RailUpdateSign';
import { RailUpdatedSign } from './components/rail-updated-sign/RailUpdatedSign';
import { useRailMenu, type RailMenuOptions } from './hooks/useRailMenu';
import styles from './WorkbenchRail.module.css';

interface WorkbenchRailProps extends RailMenuOptions {
	/** Whether the Sidebar's list shows; absent where it fills the window and no tile hides it. */
	readonly listOpen: boolean | undefined;
	/** Opens Ports & Processes; absent where the Session lists none. */
	readonly onProcessesPage: ((source: 'button' | 'keyboard') => void) | undefined;
	/**
	 * A press on a Project's tile, or on the mark for null: shows the Sidebar's list of it, or hides the
	 * list that shows it already.
	 */
	readonly onScope: (projectId: string | null) => void;
	readonly onSettings: (() => void) | undefined;
	/** Opens the page of what each version changed; absent where the host has none. */
	readonly onShowReleaseNotes: (() => void) | undefined;
	/** The person has looked at what `updatedVersion` changed, or closed that. */
	readonly onVersionTold: () => void;
	/** False while the window shows no Workspace to open the page in. */
	readonly processesPageAvailable: boolean;
	readonly processesPageShortcutLabel: string | undefined;
	/** The Agents of each Project, and under null of the Workspaces in none. */
	readonly projectAgents: ReadonlyMap<string | null, WorkbenchProjectAgentsView>;
	readonly renameProject: (projectId: string, name: string) => void;
	readonly settingsLabel: string;
	readonly settingsShortcutId: string;
	readonly settingsShortcutLabel: string | undefined;
	/** Update's sign, or the mark on Settings that a newer version is out; absent while neither shows. */
	readonly update: WorkbenchClientUpdateView | undefined;
	/** The version that installed itself as Orchbee opened, until the person has looked at it. */
	readonly updatedVersion: WorkbenchUpdatedVersion | undefined;
}

/** A right click asks for a menu alone, so the keys stay with what has them and return there. */
function keepKeys(event: React.MouseEvent): void {
	if (event.button !== 0 || event.ctrlKey) event.preventDefault();
}

/** A held finger opens the menu before it lifts, which is then no press of what it rested on. */
function takeNoPress(event: React.MouseEvent): void {
	event.stopPropagation();
}

/** The keys that open a row's menu ask here for the one a right click on the focused control opens. */
function askForMenu(event: React.KeyboardEvent<HTMLElement>): void {
	const { currentTarget, target } = event;
	if (
		!(target instanceof Element) ||
		!currentTarget.contains(target) ||
		!matchesNavigationMenuShortcut(event.nativeEvent)
	) {
		return;
	}
	event.preventDefault();
	const { right, top } = target.getBoundingClientRect();
	target.dispatchEvent(
		new MouseEvent('contextmenu', {
			bubbles: true,
			cancelable: true,
			clientX: right,
			clientY: top,
		}),
	);
}

/**
 * The narrow bar at the window's start, which stays while the Sidebar's list beside it hides: the
 * product's mark, which has the list show every Workspace, a tile for each Project, which has it show
 * that one, and at the foot what belongs to no Workspace, Update's sign above the doors while a newer
 * version waits for the person, or in its place the one that says a version installed itself. The
 * raised tile, whose list shows, hides it, so each tile is its own way back. It switches what the
 * list shows, never what the window does. A tile has the menu of its Project's heading in the list,
 * and everything else the list's own.
 */
export const WorkbenchRail = React.memo(function WorkbenchRail({
	activateWorkspace,
	createWorkspace,
	iconChoices,
	listOpen,
	machineMarks,
	messages,
	navigationIcons,
	onProcessesPage,
	onScope,
	onSettings,
	onShowReleaseNotes,
	onVersionTold,
	processesPageAvailable,
	processesPageShortcutLabel,
	projectAgents,
	projectWorkspaceState,
	removeProject,
	renameProject,
	settingsLabel,
	settingsShortcutId,
	settingsShortcutLabel,
	sidebarMenu,
	subscribeNavigation,
	update,
	updatedVersion,
	workspaceLocationSource,
	worktreeCommands,
}: WorkbenchRailProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { projects, scopedProjectId, workspaces } = projectWorkspaceState;
	const menu = useRailMenu({
		activateWorkspace,
		createWorkspace,
		iconChoices,
		machineMarks,
		messages,
		navigationIcons,
		projectWorkspaceState,
		removeProject,
		sidebarMenu,
		subscribeNavigation,
		workspaceLocationSource,
		worktreeCommands,
	});
	const allWorkspaces = intl.formatMessage(workbenchMessages.railAllWorkspaces);
	const askingOf = (projectId: string | null) => projectAgents.get(projectId)?.asking ?? null;
	const labelOf = (scope: string, asking: WorkbenchProjectAgentsView['asking']) =>
		asking === null
			? scope
			: intl.formatMessage(workbenchMessages.railScopeState, { scope, state: asking.status });
	const projectsReference = React.useRef<HTMLDivElement>(null);
	// The scope also follows the window, so its tile comes into view where the Projects scroll.
	React.useEffect(() => {
		if (scopedProjectId === null) return;
		projectsReference.current
			?.querySelector('[aria-pressed="true"]')
			?.scrollIntoView({ block: 'nearest' });
	}, [scopedProjectId]);
	const pressProcessesPage = useMemoizedFn((event: React.MouseEvent) =>
		onProcessesPage?.(event.detail === 0 ? 'keyboard' : 'button'),
	);
	return (
		<>
			<ContextMenu open={menu.open} onOpenChange={menu.onOpenChange}>
				<ContextMenuTrigger
					render={
						<nav
							aria-label={intl.formatMessage(workbenchMessages.railLabel)}
							className={styles['root']}
							data-list-beside={listOpen !== false || undefined}
							data-slot='workbench-rail'
						/>
					}
					onClickCapture={menu.open ? takeNoPress : undefined}
					onContextMenu={ignorePortaledMenuRequest}
					onKeyDown={askForMenu}
					onMouseDown={keepKeys}
					onTouchStart={ignorePortaledMenuRequest}
				>
					{/* Before every control over it, so each takes itself out of the region. */}
					<div
						aria-hidden='true'
						className={styles['dragRegion']}
						data-slot='workbench-window-drag-region'
					/>
					<div className={styles['head']} data-slot='workbench-rail-head'>
						<RailScopeButton
							expanded={scopedProjectId === null ? listOpen : undefined}
							label={labelOf(allWorkspaces, askingOf(null))}
							menuOpen={menu.openOf(null)}
							pressed={scopedProjectId === null}
							slot='workbench-rail-all'
							state={askingOf(null)}
							tooltip={allWorkspaces}
							onPress={() => onScope(null)}
						>
							<RailMark />
						</RailScopeButton>
					</div>
					<div
						className={styles['projects']}
						data-slot='workbench-rail-projects'
						ref={projectsReference}
					>
						{projects.map((project) => (
							<RailScopeButton
								key={project.id}
								choosingIcon={menu.choosingIcon?.id === project.id}
								expanded={scopedProjectId === project.id ? listOpen : undefined}
								label={labelOf(project.name, askingOf(project.id))}
								menuOpen={menu.openOf(project.id)}
								pressed={scopedProjectId === project.id}
								slot='workbench-rail-project'
								state={askingOf(project.id)}
								projectId={project.id}
								onPress={() => onScope(project.id)}
								onReach={() => menu.prefetch(project.id)}
							>
								<NavigationIcon size='tile' view={projectTileIconView(iconChoices, project)} />
							</RailScopeButton>
						))}
					</div>
					<div className={styles['foot']}>
						{update?.shows === 'sign' ? (
							<RailUpdateSign
								source={update.source}
								onShowReleaseNotes={onShowReleaseNotes}
								onUpdate={update.onUpdate}
							/>
						) : null}
						{updatedVersion === undefined || update?.shows === 'sign' ? null : (
							<RailUpdatedSign
								since={updatedVersion.since}
								version={updatedVersion.version}
								onShowReleaseNotes={onShowReleaseNotes}
								onTold={onVersionTold}
							/>
						)}
						{onProcessesPage === undefined ? null : (
							<RailDoor
								icon='plug'
								label={intl.formatMessage(processesPageMessages.openPage)}
								onPress={processesPageAvailable ? pressProcessesPage : undefined}
								shortcutId={WORKBENCH_ACTION_IDS.openProcessesPage}
								shortcutLabel={processesPageShortcutLabel}
								slot='workbench-rail-processes'
							/>
						)}
						<RailDoor
							icon='settings'
							label={
								update?.shows === 'mark'
									? intl.formatMessage(workbenchMessages.updateNewVersionAt, {
											place: settingsLabel,
										})
									: settingsLabel
							}
							marked={update?.shows === 'mark'}
							onPress={onSettings}
							shortcutId={settingsShortcutId}
							shortcutLabel={settingsShortcutLabel}
							slot='workbench-rail-settings'
						/>
					</div>
				</ContextMenuTrigger>
				<WorkbenchActionContextMenuContent entries={menu.entries} />
			</ContextMenu>
			<RailProjectCard
				listReference={projectsReference}
				projectAgents={projectAgents}
				projects={projects}
				workspaces={workspaces}
			/>
			{menu.choosingIcon === null ||
			navigationIcons === undefined ||
			iconChoices === null ? null : (
				<RailProjectIconChooser
					// Each Project opens the chooser anew, on the page of its own picture.
					key={menu.choosingIcon.id}
					choices={iconChoices}
					choose={navigationIcons.choose}
					listReference={projectsReference}
					messages={messages.iconPicker}
					project={menu.choosingIcon}
					onClose={menu.closeIconChooser}
				/>
			)}
			{menu.renaming === null ? null : (
				<ProjectRenameDialog
					messages={messages}
					onClose={menu.closeRename}
					onRename={renameProject}
					project={menu.renaming}
				/>
			)}
		</>
	);
});
