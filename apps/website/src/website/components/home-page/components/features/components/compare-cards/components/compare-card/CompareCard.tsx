import type { ReactElement, ReactNode } from 'react';

import { CardWords } from '../../../card-words/CardWords';
import styles from './CompareCard.module.css';

/** One of the two cards that compare: two sentences over their picture, which runs on past the card's
 * edges. */
export function CompareCard({
	title,
	lead,
	look,
	children,
}: {
	title: string;
	lead: string;
	look: 'quiet' | 'petrol';
	children: ReactNode;
}): ReactElement {
	return (
		<article className={styles['card']} data-look={look}>
			<CardWords title={title} lead={lead} quiet={look === 'quiet'} />
			<div className={styles['picture']}>{children}</div>
		</article>
	);
}
