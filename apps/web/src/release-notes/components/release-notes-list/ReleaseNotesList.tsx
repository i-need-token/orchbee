import { releaseNotesMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReleaseNotesVersion } from '@orchbee/release-notes';
import type * as React from 'react';

import { ReleaseVersion } from './components/release-version/ReleaseVersion';
import styles from './ReleaseNotesList.module.css';

interface ReleaseNotesListProps {
	/** The version this window runs; null where it is not known. */
	readonly running: string | null;
	/** Newest first. */
	readonly versions: readonly ReleaseNotesVersion[];
	/** A newer version that waits. */
	readonly waiting?:
		| {
				/** Takes it. */
				readonly control: React.ReactNode;
				/** Where taking it stands, once someone did. */
				readonly progress: string | undefined;
				readonly version: string;
		  }
		| undefined;
}

/**
 * What each version changed, newest first, one line for each. The version that runs is open and so is
 * one that waits above it, or the newest one where neither is there; the others open at a press.
 */
export function ReleaseNotesList({
	running,
	versions,
	waiting,
}: ReleaseNotesListProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const notesOf = (version: string): ReleaseNotesVersion | undefined =>
		versions.find((notes) => notes.version === version);
	const others = versions.filter(({ version }) => version !== waiting?.version);
	const newest = waiting === undefined ? others[0]?.version : undefined;
	const opened = running !== null && notesOf(running) !== undefined ? running : newest;
	return (
		<ul className={styles['root']}>
			{waiting === undefined ? null : (
				<ReleaseVersion
					key={waiting.version}
					control={waiting.control}
					initiallyOpen
					mark={waiting.progress ?? intl.formatMessage(releaseNotesMessages.versionWaiting)}
					notes={notesOf(waiting.version)}
					version={waiting.version}
				/>
			)}
			{others.map((notes) => (
				<ReleaseVersion
					key={notes.version}
					initiallyOpen={notes.version === opened}
					mark={
						notes.version === running
							? intl.formatMessage(releaseNotesMessages.versionRunning)
							: undefined
					}
					notes={notes}
					version={notes.version}
				/>
			))}
		</ul>
	);
}
