import { releaseNotesMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import {
	RELEASE_NOTE_KINDS,
	type ReleaseNoteKind,
	type ReleaseNotesVersion,
} from '@orchbee/release-notes';
import { ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { ReleaseNoteText } from '../release-note-text/ReleaseNoteText';
import styles from './ReleaseVersion.module.css';

interface ReleaseVersionProps {
	/** Ends the line, as the button that takes a version that waits. */
	readonly control?: React.ReactNode;
	readonly initiallyOpen: boolean;
	/** What the version is to this window, after its number. */
	readonly mark?: string | undefined;
	/** Without them the version is its line alone. */
	readonly notes: ReleaseNotesVersion | undefined;
	readonly version: string;
}

const KIND_LABELS = {
	fixed: releaseNotesMessages.kindFixed,
	improved: releaseNotesMessages.kindImproved,
	new: releaseNotesMessages.kindNew,
} as const satisfies Readonly<Record<ReleaseNoteKind, MessageDescriptor>>;

/**
 * One version: a line with its number, its first title and its day, which a press opens into what
 * the version added, improved and fixed.
 */
export function ReleaseVersion({
	control,
	initiallyOpen,
	mark,
	notes,
	version,
}: ReleaseVersionProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = React.useState(initiallyOpen);
	const headline = notes?.entries.find(({ title }) => title !== null);
	let about: React.ReactNode = mark;
	// Open, the version says it below.
	if (mark === undefined && !open && headline !== undefined) {
		about = (
			<span lang={headline.language}>
				<ReleaseNoteText spans={headline.title ?? []} />
			</span>
		);
	}
	const words = (
		<>
			<span className={styles['number']}>{version}</span>
			<span className={styles['about']}>{about}</span>
		</>
	);
	return (
		<li className={styles['root']}>
			<div className={styles['line']}>
				<h2 className={styles['heading']}>
					{notes === undefined ? (
						<span className={styles['name']}>{words}</span>
					) : (
						<button
							aria-expanded={open}
							className={styles['name']}
							type='button'
							onClick={() => setOpen(!open)}
						>
							<ProductIcon name={open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
							{words}
						</button>
					)}
				</h2>
				<span className={styles['end']}>
					{notes === undefined ? null : (
						<time className={styles['date']} dateTime={notes.date}>
							{/* A calendar day, the same one everywhere. */}
							{intl.formatDate(notes.date, { dateStyle: 'medium', timeZone: 'UTC' })}
						</time>
					)}
					{control}
				</span>
			</div>
			{notes === undefined || !open ? null : (
				<div className={styles['notes']}>
					{RELEASE_NOTE_KINDS.map((kind) => {
						const entries = notes.entries.filter((entry) => entry.kind === kind);
						if (entries.length === 0) return null;
						return (
							<section key={kind} className={styles['kind']}>
								<h3 className={styles['kindLabel']}>{intl.formatMessage(KIND_LABELS[kind])}</h3>
								<ul className={styles['entries']}>
									{entries.map(({ id, language, text, title }) => (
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
			)}
		</li>
	);
}
