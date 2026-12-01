import { fileTimelineMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { ScmGraphItem } from '../../../../graph/scm-graph-tree';
import styles from './ScmGraphMoreRow.module.css';

interface ScmGraphMoreRowProps {
	/** The row as the graph's latest load made it: another load makes another. */
	readonly item: ScmGraphItem;
	readonly onLoad: () => void;
}

/** The last row while there is more, which loads it as it comes into sight, as VS Code's does. */
export function ScmGraphMoreRow({ item, onLoad }: ScmGraphMoreRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	React.useEffect(() => {
		const timer = setTimeout(onLoad, 0);
		return () => clearTimeout(timer);
	}, [item, onLoad]);
	return (
		<span
			aria-label={intl.formatMessage(fileTimelineMessages.loadMore)}
			className={styles['root']}
			role='img'
		/>
	);
}
