import { ProductIcon, type ProductIconName } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GraphColor } from '../../../../graph/graph-colors';
import { GitGraphName } from '../../../git-graph-name/GitGraphName';
import styles from './GitGraphBranchRow.module.css';

interface GitGraphBranchRowProps {
	/** Buttons that take the place of `trailing` while the row is pointed at or has the keys. */
	readonly actions?: ReactNode;
	/** The color of its line in the graph; null while the graph leaves it out. */
	readonly color: GraphColor | null;
	/** Whether it is what is checked out. */
	readonly current?: boolean | undefined;
	/** What stands behind the name whether or not the row stands out. */
	readonly details?: ReactNode;
	readonly icon: ProductIconName;
	readonly name: string;
	/** Whether the pointer or the keys are on it. */
	readonly standsOut: boolean;
	readonly trailing?: ReactNode;
}

/** A row of the list of branches. */
export function GitGraphBranchRow({
	actions,
	color,
	current = false,
	details,
	icon,
	name,
	standsOut,
	trailing,
}: GitGraphBranchRowProps): ReactNode {
	return (
		<span
			className={styles['root']}
			data-current={current ? '' : undefined}
			data-hidden={color === null ? '' : undefined}
		>
			<span className={styles['icon']} data-color={color ?? undefined}>
				<ProductIcon name={icon} />
			</span>
			<span className={styles['name']} data-tree-hover={name}>
				<GitGraphName name={name} />
			</span>
			{details}
			{standsOut && actions !== undefined ? (
				<span className={styles['actions']}>{actions}</span>
			) : (
				<span className={styles['trailing']}>{trailing}</span>
			)}
		</span>
	);
}
