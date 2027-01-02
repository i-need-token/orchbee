import type * as React from 'react';

import { useLoadedPage } from '../../hooks/useLoadedPage';
import { loadProcessesPage } from '../../processes-page/loadProcessesPage';
import type { WorkbenchProcessesView } from '../../types/workbench-processes';
import type { WorkbenchProcessesPageHost } from '../../types/workbench-processes-page';
import styles from './ProcessesPagePlace.module.css';

interface ProcessesPagePlaceProps {
	/** Whether the page takes the keyboard, as the focused Panel's content of the shown Tab does. */
	readonly autoFocus: boolean;
	readonly contentId: string;
	/** Null where the Session lists nothing, which then has no such page either. */
	readonly host: WorkbenchProcessesPageHost | null;
	/** Whether what holds the page shows it, which a Panel of a Tab being replaced does not. */
	readonly shown: boolean;
	readonly view: WorkbenchProcessesView;
}

/** The page of ports and processes where it stands: in a Panel, or in a window without a Workspace. */
export function ProcessesPagePlace({
	autoFocus,
	contentId,
	host,
	shown,
	view,
}: ProcessesPagePlaceProps): React.ReactNode {
	const Page = useLoadedPage(loadProcessesPage);
	return (
		<div className={styles['root']} data-slot='workbench-processes-page-place'>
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
