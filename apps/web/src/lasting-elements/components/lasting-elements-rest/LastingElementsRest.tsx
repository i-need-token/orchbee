import type { ReactNode } from 'react';

import type { LastingElements } from '../../LastingElements';
import styles from './LastingElementsRest.module.css';

interface LastingElementsRestProps {
	readonly elements: Pick<LastingElements<never>, 'attachRest'>;
}

/** Where elements rest between the places that show them, out of sight and as they were left. */
export function LastingElementsRest({ elements }: LastingElementsRestProps): ReactNode {
	return <div className={styles['root']} ref={elements.attachRest} />;
}
