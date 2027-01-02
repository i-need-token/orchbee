import * as React from 'react';

import { useLoadedPage } from '../../hooks/useLoadedPage';
import { usePageInSight } from '../../hooks/usePageInSight';
import type { WorkbenchUsagePageHost } from '../../types/workbench-usage-page';
import { loadUsagePage } from '../../usage-page/loadUsagePage';
import { subscribeToNothing } from '../../utils/subscribeToNothing';
import { useUsagePageKeyboard } from './hooks/useUsagePageKeyboard';
import styles from './UsagePagePlace.module.css';

interface UsagePagePlaceProps {
	/** Whether the page takes the keyboard, as the focused Panel's content of the shown Tab does. */
	readonly autoFocus: boolean;
	readonly contentId: string;
	readonly host: WorkbenchUsagePageHost;
	/** Whether what holds the page shows it, which a Panel of a Tab being replaced does not. */
	readonly shown: boolean;
}

/** The usage page where it stands: in a Panel, or in a window that has no Workspace. */
export function UsagePagePlace({
	autoFocus,
	contentId,
	host: { bindFocus, chart, limits, onChart, otherMachines, sourceOf },
	shown,
}: UsagePagePlaceProps): React.ReactNode {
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
			data-slot='workbench-usage-page-place'
			ref={rootReference}
			tabIndex={-1}
		>
			{Page === null ? null : (
				<Page
					key={contentId}
					chart={chart}
					inSight={inSight}
					limits={limits}
					source={sourceOf(contentId)}
					onChart={onChart}
				/>
			)}
		</div>
	);
}
