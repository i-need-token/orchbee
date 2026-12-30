import * as React from 'react';

import { usePageInSight } from '../../../../../../../../hooks/usePageInSight';
import type { WorkbenchUsagePageHost } from '../../../../../../../../types/workbench-usage-page';
import { loadUsagePage } from '../../../../../../../../usage-page/loadUsagePage';
import { subscribeToNothing } from '../../../../../../../../utils/subscribeToNothing';
import type { PanelUsageContent } from '../../../../../../model/panel-workspace-state';
import { useLoadedPage } from '../../hooks/useLoadedPage';
import { useUsagePageKeyboard } from './hooks/useUsagePageKeyboard';
import styles from './WorkbenchPanelUsage.module.css';

interface WorkbenchPanelUsageProps {
	/** Whether the page takes the keyboard, as the focused Panel's content of the shown Tab does. */
	readonly autoFocus: boolean;
	readonly content: PanelUsageContent;
	readonly host: WorkbenchUsagePageHost;
	/** Whether the Panel shows its Tab, which a Tab being replaced does not. */
	readonly shown: boolean;
}

/** A Panel's usage page. */
export function WorkbenchPanelUsage({
	autoFocus,
	content: { contentId },
	host: { bindFocus, chart, limitsShown, onChart, otherMachines, sourceOf },
	shown,
}: WorkbenchPanelUsageProps): React.ReactNode {
	const rootReference = React.useRef<HTMLDivElement>(null);
	const Page = useLoadedPage(loadUsagePage);
	const inSight = usePageInSight(shown);
	useUsagePageKeyboard(rootReference, { autoFocus, bindFocus, contentId });
	// The page draws the machines' names, which its source reads as they are then.
	React.useSyncExternalStore(
		otherMachines?.subscribe ?? subscribeToNothing,
		() => otherMachines?.getSnapshot() ?? null,
	);
	return (
		<div
			className={styles['root']}
			data-slot='workbench-panel-usage'
			ref={rootReference}
			tabIndex={-1}
		>
			{Page === null ? null : (
				<Page
					key={contentId}
					chart={chart}
					inSight={inSight}
					limitsShown={limitsShown}
					source={sourceOf(contentId)}
					onChart={onChart}
				/>
			)}
		</div>
	);
}
