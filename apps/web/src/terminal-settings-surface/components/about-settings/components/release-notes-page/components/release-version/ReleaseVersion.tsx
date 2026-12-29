import type { ReleaseNotesVersion } from '@orchbee/release-notes';
import type * as React from 'react';

import { ReleaseChanges, ReleaseDay } from '../../../../../../../release-notes';
import styles from './ReleaseVersion.module.css';

interface ReleaseVersionProps {
	/** Takes the version, while it waits. */
	readonly control?: React.ReactNode;
	/** What the version is to this window. */
	readonly mark?: string | undefined;
	/**
	 * What it brought, newest first, with the versions skipped on the way to it; without any, the
	 * version is its line alone.
	 */
	readonly notes: readonly ReleaseNotesVersion[];
	readonly version: string;
}

/** A version by its number and day, and what it added, improved and fixed. */
export function ReleaseVersion({
	control,
	mark,
	notes,
	version,
}: ReleaseVersionProps): React.ReactNode {
	const day = notes[0]?.date;
	return (
		<section className={styles['root']}>
			<header className={styles['head']}>
				<h2 className={styles['number']}>{version}</h2>
				{mark === undefined ? null : <span className={styles['mark']}>{mark}</span>}
				<span className={styles['end']}>
					{day === undefined ? null : <ReleaseDay date={day} />}
					{control}
				</span>
			</header>
			<ReleaseChanges versions={notes} />
		</section>
	);
}
