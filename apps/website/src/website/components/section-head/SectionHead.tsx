import type { ReactElement, ReactNode } from 'react';

import styles from './SectionHead.module.css';

// A section's sentence, and a quieter one that explains it, in the middle over the section's picture.
export function SectionHead({ title, lead }: { title: ReactNode; lead: ReactNode }): ReactElement {
	return (
		<header className={styles['head']}>
			<h2 className={styles['title']}>{title}</h2>
			<p className={styles['lead']}>{lead}</p>
		</header>
	);
}
