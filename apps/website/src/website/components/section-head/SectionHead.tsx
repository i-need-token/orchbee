import type { ReactElement, ReactNode } from 'react';

import { Phrases } from '../phrases/Phrases';
import styles from './SectionHead.module.css';

// A section's sentence, a quieter one that explains it and, where something about it is unusual, a small
// note under them, in the middle over the section's picture.
export function SectionHead({
	title,
	lead,
	note,
}: {
	title: ReactNode;
	lead: ReactNode;
	note?: ReactNode;
}): ReactElement {
	return (
		<header className={styles['head']}>
			<h2 className={styles['title']}>
				<Phrases>{title}</Phrases>
			</h2>
			<p className={styles['lead']}>
				<Phrases>{lead}</Phrases>
			</p>
			{note === undefined ? null : (
				<p className={styles['note']}>
					<Phrases>{note}</Phrases>
				</p>
			)}
		</header>
	);
}
