import type { ReactElement, ReactNode } from 'react';

import styles from './FeatureCard.module.css';

/** One of the cards that stand side by side: two sentences over their picture, which runs on past the
 * card's edges. */
export function FeatureCard({
	title,
	lead,
	look,
	children,
}: {
	title: string;
	lead: string;
	look?: 'quiet' | 'cobalt';
	children: ReactNode;
}): ReactElement {
	return (
		<article className={styles['card']} data-look={look}>
			<h3 className={styles['title']}>{title}</h3>
			<p className={styles['lead']}>{lead}</p>
			<div className={styles['picture']}>{children}</div>
		</article>
	);
}
