import type { ReactNode } from 'react';

import styles from './RingKey.module.css';

interface RingKeyProps {
	/** Which half of an account's ring it points at. */
	readonly half: 'left' | 'right';
}

/** An account's ring in small, the half that a line is about strong. */
export function RingKey({ half }: RingKeyProps): ReactNode {
	return (
		<svg aria-hidden='true' className={styles['root']} strokeWidth={1.75} viewBox='0 0 14 14'>
			<path d='M5.5 12.1A5.3 5.3 0 0 1 5.5 1.9' data-meant={half === 'left' ? '' : undefined} />
			<path d='M8.5 1.9A5.3 5.3 0 0 1 8.5 12.1' data-meant={half === 'right' ? '' : undefined} />
		</svg>
	);
}
