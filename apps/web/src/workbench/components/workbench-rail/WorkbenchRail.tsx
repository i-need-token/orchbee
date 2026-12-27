import { useMemoizedFn } from '@orchbee/foundation/react';
import { processesPageMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import { WORKBENCH_ACTION_IDS } from '../../actions/workbench-action-ids';
import { RailDoor } from './components/rail-door/RailDoor';
import { RailMark } from './components/rail-mark/RailMark';
import { RailScopeButton } from './components/rail-scope-button/RailScopeButton';
import styles from './WorkbenchRail.module.css';

interface WorkbenchRailProps {
	/** Has the Sidebar list every Workspace, and shows it where it hides. */
	readonly onAllWorkspaces: () => void;
	/** Opens Ports & Processes; absent where the Session lists none. */
	readonly onProcessesPage: ((source: 'button' | 'keyboard') => void) | undefined;
	readonly onSettings: (() => void) | undefined;
	/** False while the window shows no Workspace to open the page in. */
	readonly processesPageAvailable: boolean;
	readonly processesPageShortcutLabel: string | undefined;
	readonly settingsLabel: string;
	readonly settingsShortcutId: string;
	readonly settingsShortcutLabel: string | undefined;
}

/**
 * The narrow bar at the window's start, which stays while the Sidebar's list beside it hides: the
 * product's mark, which has the list show every Workspace, and at the foot what belongs to no
 * Workspace. It switches what the list shows, never what the window does.
 */
export const WorkbenchRail = React.memo(function WorkbenchRail({
	onAllWorkspaces,
	onProcessesPage,
	onSettings,
	processesPageAvailable,
	processesPageShortcutLabel,
	settingsLabel,
	settingsShortcutId,
	settingsShortcutLabel,
}: WorkbenchRailProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const allWorkspaces = intl.formatMessage(workbenchMessages.railAllWorkspaces);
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
					label={allWorkspaces}
					pressed
					slot='workbench-rail-all'
					tooltip={allWorkspaces}
					onPress={onAllWorkspaces}
				>
					<RailMark />
				</RailScopeButton>
			</div>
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
