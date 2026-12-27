import type { ReactNode } from 'react';

import { AgentStateGlyph } from '../../../../../../../../../agent-state-glyph';
import styles from './RequestTitle.module.css';

interface RequestTitleProps {
	/** What the Agent asks. */
	readonly children: ReactNode;
	/** Which of several it is, with the way to the others; null for one alone. */
	readonly end: ReactNode;
}

/**
 * What the Agent asks, first in its card under the hexagon the Agent's row shows while it waits for
 * the person, and at its end which of several it is.
 */
export function RequestTitle({ children, end }: RequestTitleProps): ReactNode {
	return (
		<div className={styles['root']}>
			<span className={styles['sign']}>
				<AgentStateGlyph status={{ shape: 'hex', tone: 'attention' }} />
			</span>
			<div className={styles['words']}>{children}</div>
			{end === null ? null : <div className={styles['end']}>{end}</div>}
		</div>
	);
}
