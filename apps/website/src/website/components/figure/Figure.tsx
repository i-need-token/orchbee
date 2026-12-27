import type { ReactElement, ReactNode } from 'react';

import styles from './Figure.module.css';
import type { Story } from './tellStory';

/**
 * A drawn figure that tells a story, which a script plays (`createFigurePlayer`). `hidden` leaves it out
 * of the page until the script shows it. It takes the size of what holds it.
 */
export function Figure({
	story,
	hidden,
	children,
}: {
	story: Pick<Story<string>, 'length' | 'still'>;
	hidden: boolean;
	children: ReactNode;
}): ReactElement {
	return (
		<div
			className={styles['figure']}
			data-figure={story.length}
			data-still={story.still}
			hidden={hidden}
		>
			{children}
		</div>
	);
}
