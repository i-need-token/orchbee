import { useOrchbeeIntl } from '@orchbee/i18n';
import { RELEASE_NOTE_KINDS, type ReleaseNotesVersion } from '@orchbee/release-notes';
import type * as React from 'react';

import { RELEASE_NOTE_KIND_LABELS } from '../../release-note-kind-labels';
import { ReleaseNoteText } from '../release-note-text/ReleaseNoteText';
import styles from './ReleaseChanges.module.css';

interface ReleaseChangesProps {
	/** Newest first. Those of several stand together, as what one update brings. */
	readonly versions: readonly ReleaseNotesVersion[];
}

/**
 * Everything `versions` added, improved and fixed, in whole words. Within a kind the entries with a
 * title, which are the larger changes, come before the others.
 */
export function ReleaseChanges({ versions }: ReleaseChangesProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const all = versions.flatMap(({ entries, version }) =>
		entries.map((entry) => ({ ...entry, id: `${version} ${entry.id}` })),
	);
	return (
		<div className={styles['root']}>
			<div className={styles['kinds']}>
				{RELEASE_NOTE_KINDS.map((kind) => {
					const entries = all.filter((entry) => entry.kind === kind);
					if (entries.length === 0) return null;
					return (
						<section key={kind} className={styles['kind']}>
							<h3 className={styles['label']}>
								{intl.formatMessage(RELEASE_NOTE_KIND_LABELS[kind])}
							</h3>
							<ul className={styles['entries']}>
								{[
									...entries.filter(({ title }) => title !== null),
									...entries.filter(({ title }) => title === null),
								].map(({ id, language, text, title }) => (
									<li key={id} lang={language}>
										{title === null ? null : (
											<p className={styles['title']}>
												<ReleaseNoteText spans={title} />
											</p>
										)}
										<p className={styles['text']}>
											<ReleaseNoteText spans={text} />
										</p>
									</li>
								))}
							</ul>
						</section>
					);
				})}
			</div>
		</div>
	);
}
