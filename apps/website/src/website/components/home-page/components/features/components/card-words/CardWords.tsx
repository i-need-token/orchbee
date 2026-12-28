import type { ReactElement } from 'react';

import { Phrases } from '../../../../../phrases/Phrases';
import styles from './CardWords.module.css';

/** What a card says over its picture: a title and a sentence or two. */
export function CardWords({
	title,
	lead,
	quiet,
}: {
	title: string;
	lead: string;
	/** Takes the weight off the title, in the card that shows how it is without Orchbee. */
	quiet?: boolean;
}): ReactElement {
	return (
		<header className={styles['words']}>
			<h3 className={styles['title']} data-quiet={quiet}>
				<Phrases>{title}</Phrases>
			</h3>
			<p className={styles['lead']}>
				<Phrases>{lead}</Phrases>
			</p>
		</header>
	);
}
