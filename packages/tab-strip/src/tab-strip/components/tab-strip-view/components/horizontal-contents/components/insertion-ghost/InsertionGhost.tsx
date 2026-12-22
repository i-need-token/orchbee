import type { CSSProperties, ReactNode } from 'react';

import { calculateTabContainerZValue } from '../../../../../../layout/calculateTabContainerZValue';
import type { Rect } from '../../../../../../utils/rectRight';
import styles from './InsertionGhost.module.css';

interface InsertionGhostProps {
	readonly bounds: Rect;
	readonly icon: ReactNode;
	readonly pinned: boolean;
	readonly title: string;
}

/**
 * The Tab a drag from elsewhere would put in the room the row opened for it, as it would stand there
 * once shown, in the accent's tint. It moves with the room as the row's own Tabs move aside.
 */
export function InsertionGhost({ bounds, icon, pinned, title }: InsertionGhostProps): ReactNode {
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-insertion-ghost=''
			data-pinned={pinned || undefined}
			style={
				{
					'--ob-comp-tab-strip-inline-size': `${bounds.width}px`,
					'--ob-comp-tab-strip-inline-start': `${bounds.x}px`,
					'--ob-comp-tab-strip-runtime-layer': calculateTabContainerZValue({
						active: true,
						kind: 'group-header',
					}),
				} satisfies CSSProperties
			}
		>
			<div className={styles['surface']}>
				<span className={styles['icon']}>{icon}</span>
				{pinned ? null : <span className={styles['title']}>{title}</span>}
			</div>
		</div>
	);
}
