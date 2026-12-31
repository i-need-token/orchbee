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
			<path d='M6.1 12.2A5.3 5.3 0 0 1 6.1 1.8' data-meant={half === 'left' ? '' : undefined} />
			<path d='M7.9 1.8A5.3 5.3 0 0 1 7.9 12.2' data-meant={half === 'right' ? '' : undefined} />
		</svg>
	);
}
