import type * as React from 'react';

import type { WorkbenchProcessesPageHost } from '../../../../../../../../types/workbench-processes-page';
import type { PanelProcessesContent } from '../../../../../../model/panel-workspace-state';
import { useLoadedProcessesPage } from './hooks/useLoadedProcessesPage';
import styles from './WorkbenchPanelProcesses.module.css';

interface WorkbenchPanelProcessesProps {
	/** Whether the page takes the keyboard, as the focused Panel's content of the shown Tab does. */
	readonly autoFocus: boolean;
	readonly content: PanelProcessesContent;
	/** Null where the Session lists nothing, which then has no such page either. */
	readonly host: WorkbenchProcessesPageHost | null;
	/** Whether the Panel shows its Tab, which a Tab being replaced does not. */
	readonly shown: boolean;
}

/** A Panel's page of ports and processes. */
export function WorkbenchPanelProcesses({
	autoFocus,
	content: { contentId, view },
	host,
	shown,
}: WorkbenchPanelProcessesProps): React.ReactNode {
	const Page = useLoadedProcessesPage();
	return (
		<div className={styles['root']} data-slot='workbench-panel-processes'>
			{Page === null || host === null ? null : (
				<Page
					key={contentId}
					autoFocus={autoFocus}
					contentId={contentId}
					host={host}
					shown={shown}
					view={view}
				/>
			)}
		</div>
	);
}
