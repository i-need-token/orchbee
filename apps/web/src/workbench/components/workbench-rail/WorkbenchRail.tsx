import { useMemoizedFn } from '@orchbee/foundation/react';
import { processesPageMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import { NavigationIcon } from '../../../navigation-icon';
import type { WorkbenchProject, WorkbenchWorkspace } from '../../../project-workspace';
import { WORKBENCH_ACTION_IDS } from '../../actions/workbench-action-ids';
import { projectTileIconView } from '../../model/workbench-navigation-icon-views';
import type { WorkbenchProjectAgentsView } from '../../types/workbench-agent-overview';
import type { WorkbenchNavigationIconChoices } from '../../types/workbench-navigation-icons';
import { RailDoor } from './components/rail-door/RailDoor';
import { RailMark } from './components/rail-mark/RailMark';
import { RailProjectCard } from './components/rail-project-card/RailProjectCard';
import { RailScopeButton } from './components/rail-scope-button/RailScopeButton';
import styles from './WorkbenchRail.module.css';

interface WorkbenchRailProps {
	readonly iconChoices: WorkbenchNavigationIconChoices | null;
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
	/** False while the window shows no Workspace to open the page in. */
	readonly processesPageAvailable: boolean;
	readonly processesPageShortcutLabel: string | undefined;
	/** The Agents of each Project, and under null of the Workspaces in none. */
	readonly projectAgents: ReadonlyMap<string | null, WorkbenchProjectAgentsView>;
	/** In the Server's order. */
	readonly projects: readonly WorkbenchProject[];
	/** The Project the Sidebar lists; null while it lists every Workspace. */
	readonly scopedProjectId: string | null;
	readonly settingsLabel: string;
	readonly settingsShortcutId: string;
	readonly settingsShortcutLabel: string | undefined;
	readonly workspaces: readonly WorkbenchWorkspace[];
}

/**
 * The narrow bar at the window's start, which stays while the Sidebar's list beside it hides: the
 * product's mark, which has the list show every Workspace, a tile for each Project, which has it show
 * that one, and at the foot what belongs to no Workspace. The raised tile, whose list shows, hides it,
 * so each tile is its own way back. It switches what the list shows, never what the window does.
 */
export const WorkbenchRail = React.memo(function WorkbenchRail({
	iconChoices,
	listOpen,
	onProcessesPage,
	onScope,
	onSettings,
	processesPageAvailable,
	processesPageShortcutLabel,
	projectAgents,
	projects,
	scopedProjectId,
	settingsLabel,
	settingsShortcutId,
	settingsShortcutLabel,
	workspaces,
}: WorkbenchRailProps): React.ReactNode {
	const intl = useOrchbeeIntl();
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
		<nav
			aria-label={intl.formatMessage(workbenchMessages.railLabel)}
			className={styles['root']}
			data-slot='workbench-rail'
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
						expanded={scopedProjectId === project.id ? listOpen : undefined}
						label={labelOf(project.name, askingOf(project.id))}
						pressed={scopedProjectId === project.id}
						slot='workbench-rail-project'
						state={askingOf(project.id)}
						projectId={project.id}
						onPress={() => onScope(project.id)}
					>
						<NavigationIcon size='tile' view={projectTileIconView(iconChoices, project)} />
					</RailScopeButton>
				))}
			</div>
			<RailProjectCard
				listReference={projectsReference}
				projectAgents={projectAgents}
				projects={projects}
				workspaces={workspaces}
			/>
			<div className={styles['foot']}>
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
					label={settingsLabel}
					onPress={onSettings}
					shortcutId={settingsShortcutId}
					shortcutLabel={settingsShortcutLabel}
					slot='workbench-rail-settings'
				/>
			</div>
		</nav>
	);
});
