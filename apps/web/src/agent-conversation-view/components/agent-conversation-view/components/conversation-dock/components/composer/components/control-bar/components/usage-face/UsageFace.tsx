import type { ReactNode } from 'react';

import type { UsageShown } from '../../types/usage-shown';
import { ContextGauge } from '../context-gauge/ContextGauge';
import styles from './UsageFace.module.css';

interface UsageFaceProps {
	readonly shown: UsageShown;
	/** Whether the share has room beside its ring. */
	readonly roomy: boolean;
}

/**
 * What the usage button shows: the ring of the context with the share it is at, or the tokens used
 * where the Agent does not tell how many it has, then the quota.
 */
export function UsageFace({ roomy, shown }: UsageFaceProps): ReactNode {
	const { context, quota, warning } = shown;
	return (
		<span className={styles['root']} data-warning={warning ? '' : undefined}>
			{context === null || context.share === null ? null : <ContextGauge share={context.share} />}
			{context === null || context.figure === '' || (context.share !== null && !roomy) ? null : (
				<span>{context.figure}</span>
			)}
			{quota === null ? null : <span className={styles['quota']}>{quota}</span>}
		</span>
	);
}
