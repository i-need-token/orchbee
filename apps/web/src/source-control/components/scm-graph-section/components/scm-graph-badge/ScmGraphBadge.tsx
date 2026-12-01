import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ScmGraphLabel } from '../../../../graph/scm-graph-labels';
import styles from './ScmGraphBadge.module.css';

interface ScmGraphBadgeProps {
	/** Whether a long name ends in an ellipsis, as it does in a row. */
	readonly clipped: boolean;
	readonly label: ScmGraphLabel;
}

/** A reference of a commit in its lane's color, or how many of one color and kind there are. */
export function ScmGraphBadge({
	clipped,
	label: { color, count, icon, name },
}: ScmGraphBadgeProps): ReactNode {
	return (
		<span
			className={styles['root']}
			data-clipped={clipped ? '' : undefined}
			data-color={color ?? undefined}
		>
			<span className={styles['content']}>
				{count > 1 ? <span className={styles['count']}>{count}</span> : null}
				<span className={styles['icon']}>
					{icon === 'git-branch' ? (
						// VS Code draws a branch's icon smaller than the others.
						<ProductIcon name={icon} size='disclosure' />
					) : (
						<ProductIcon name={icon} />
					)}
				</span>
				{name === null ? null : <span className={styles['name']}>{name}</span>}
			</span>
		</span>
	);
}
