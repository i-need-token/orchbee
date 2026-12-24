import type { ReactElement, ReactNode } from 'react';

import styles from './Figure.module.css';
import type { Story } from './tellStory';

/**
 * A drawn figure that tells a story. It plays while it is on the screen, over and over
 * (`activateFigures`), unless a demo plays it by itself (`demo`). `hidden` leaves it out of the page
 * until a script shows it. It takes the size of what holds it.
 */
export function Figure({
	story,
	demo = false,
	hidden = false,
	children,
}: {
	story: Pick<Story<string>, 'length' | 'still'>;
	demo?: boolean;
	hidden?: boolean;
	children: ReactNode;
}): ReactElement {
	return (
		<div
			className={styles['figure']}
			data-figure={story.length}
			data-still={story.still}
			data-demo-figure={demo ? '' : undefined}
			hidden={hidden}
		>
			{children}
		</div>
	);
}
