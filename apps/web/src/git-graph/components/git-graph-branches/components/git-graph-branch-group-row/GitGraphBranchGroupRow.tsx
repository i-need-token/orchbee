import { useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import styles from './GitGraphBranchGroupRow.module.css';

interface GitGraphBranchGroupRowProps {
	readonly action?: ReactNode;
	readonly count: number;
	/** Whether the graph leaves the whole group out. */
	readonly hidden: boolean;
	readonly label: string;
}

/** The heading of a group of the list, with how many it holds. */
export function GitGraphBranchGroupRow({
	action,
	count,
	hidden,
	label,
}: GitGraphBranchGroupRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<span className={styles['root']} data-hidden={hidden ? '' : undefined}>
			<span className={styles['label']}>{label}</span>
			<span className={styles['count']}>{intl.formatNumber(count)}</span>
			<span className={styles['action']}>{action}</span>
		</span>
	);
}
