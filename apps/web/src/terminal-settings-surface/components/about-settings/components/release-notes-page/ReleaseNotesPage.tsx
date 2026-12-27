import { releaseNotesMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import * as React from 'react';

import {
	ClientUpdateButton,
	describeClientUpdateStep,
	describeClientUpdateStop,
	type ClientUpdateProgress,
} from '../../../../../client-update-progress';
import { ReleaseNotesList, useReleaseNotes, useUpdateNotes } from '../../../../../release-notes';
import type {
	TerminalSettingsAbout,
	TerminalSettingsUpdateOffer,
} from '../../../../types/terminal-settings-surface';
import { SettingsChildPage } from '../../../settings-child-page/SettingsChildPage';
import styles from './ReleaseNotesPage.module.css';

interface ReleaseNotesPageProps {
	readonly about: TerminalSettingsAbout;
	readonly onBack: () => void;
}

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;
const NO_OFFER = (): null => null;
const NO_PROGRESS = (): null => null;

/** Where the update to `offer` stands, or undefined while nobody asked for it. */
function describeProgress(
	intl: IntlShape,
	progress: ClientUpdateProgress | null,
	offer: TerminalSettingsUpdateOffer,
): string | undefined {
	if (progress === null) return undefined;
	return progress.kind === 'running'
		? describeClientUpdateStep(intl, progress, offer)
		: describeClientUpdateStop(intl, progress.reason);
}

/**
 * What each version changed, a page of About. A newer version that waits stands first, whether or
 * not it is downloaded, with the same Update as About's and where that stands, and those skipped on
 * the way to it follow.
 */
export function ReleaseNotesPage({ about, onBack }: ReleaseNotesPageProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const notes = useReleaseNotes();
	const subscribe = about.offer?.subscribe ?? NO_SUBSCRIPTION;
	const offer = React.useSyncExternalStore(subscribe, about.offer?.getSnapshot ?? NO_OFFER);
	const progress = React.useSyncExternalStore(subscribe, about.offer?.getProgress ?? NO_PROGRESS);
	const waiting = offer?.kind === 'available' || offer?.kind === 'client' ? offer : null;
	const updateNotes = useUpdateNotes(about.offer, about.version, waiting?.version);
	return (
		<SettingsChildPage title={intl.formatMessage(releaseNotesMessages.title)} onBack={onBack}>
			<ReleaseNotesList
				running={about.version}
				versions={[...updateNotes, ...(notes.kind === 'read' ? notes.versions : [])]}
				waiting={
					waiting === null
						? undefined
						: {
								control: (
									<ClientUpdateButton
										updating={progress?.kind === 'running'}
										onUpdate={about.update}
									/>
								),
								progress: describeProgress(intl, progress, waiting),
								version: waiting.version,
							}
				}
			/>
			{waiting === null ? null : (
				<span className={styles['spoken']} role='status'>
					{/* The percentage is seen; said, it would interrupt at every step of it. */}
					{describeProgress(
						intl,
						progress?.kind === 'running' ? { ...progress, percent: null } : progress,
						waiting,
					)}
				</span>
			)}
			{notes.kind === 'failed' ? (
				<p className={styles['failure']} role='status'>
					{intl.formatMessage(releaseNotesMessages.unreadable)}
				</p>
			) : null}
		</SettingsChildPage>
	);
}
