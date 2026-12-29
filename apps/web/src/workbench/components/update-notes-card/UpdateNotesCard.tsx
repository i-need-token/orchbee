import type { ReleaseNotesVersion } from '@orchbee/release-notes';
import type * as React from 'react';

import { ReleaseChanges, ReleaseDay } from '../../../release-notes';
import styles from './UpdateNotesCard.module.css';

interface UpdateNotesCardProps {
	/** What a person can do about the update. */
	readonly action: React.ReactNode;
	/** The versions it brings, or brought, newest first. */
	readonly notes: readonly ReleaseNotesVersion[];
	/** Where the update stands, or what it means for the person's work; beside the action. */
	readonly standing?: string | undefined;
	readonly title: string;
}

/**
 * What an update brings, whole and wide enough to be read, over the button that carries it out. It
 * scrolls between the two, which stay in reach.
 */
export function UpdateNotesCard({
	action,
	notes,
	standing,
	title,
}: UpdateNotesCardProps): React.ReactNode {
	const day = notes[0]?.date;
	return (
		<div className={styles['root']} data-slot='workbench-update-notes'>
			<div className={styles['scroll']}>
				<header className={styles['head']}>
					<h2 className={styles['title']}>{title}</h2>
					{day === undefined ? null : <ReleaseDay date={day} />}
				</header>
				<ReleaseChanges versions={notes} />
			</div>
			<footer className={styles['foot']}>
				<p className={styles['standing']}>{standing}</p>
				{action}
			</footer>
		</div>
	);
}
