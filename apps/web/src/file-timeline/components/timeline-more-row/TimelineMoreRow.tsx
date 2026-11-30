import { fileTimelineMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { TimelineMoreRow as TimelineMore } from '../../model/timeline-rows';
import styles from './TimelineMoreRow.module.css';

interface TimelineMoreRowProps {
	readonly onLoad: () => void;
	readonly row: TimelineMore;
}

/** The last row while there is more, which loads it as it comes into sight, as VS Code's does. */
export function TimelineMoreRow({ onLoad, row }: TimelineMoreRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	React.useEffect(() => {
		if (row.loading) return undefined;
		const timer = setTimeout(onLoad, 0);
		return () => clearTimeout(timer);
	}, [onLoad, row]);
	return (
		<span className={styles['label']}>
			{intl.formatMessage(
				row.loading ? fileTimelineMessages.loadingMore : fileTimelineMessages.loadMore,
			)}
		</span>
	);
}
