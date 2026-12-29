import { releaseNotesMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import * as React from 'react';

import {
	ClientUpdateButton,
	describeClientUpdateStep,
	describeClientUpdateStop,
	type ClientUpdateProgress,
} from '../../../../../client-update-progress';
import { selectUpdatedNotes, useReleaseNotes, useUpdateNotes } from '../../../../../release-notes';
import type {
	TerminalSettingsAbout,
	TerminalSettingsUpdateOffer,
} from '../../../../types/terminal-settings-surface';
import { SettingsChildPage } from '../../../settings-child-page/SettingsChildPage';
import { ReleaseVersion } from './components/release-version/ReleaseVersion';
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
 * What the version that runs changed, a page of About. A newer version that waits stands before it,
 * downloaded or not, with what it brings, the same Update as About's and where that stands.
 */
export function ReleaseNotesPage({ about, onBack }: ReleaseNotesPageProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const notes = useReleaseNotes();
	const subscribe = about.offer?.subscribe ?? NO_SUBSCRIPTION;
	const offer = React.useSyncExternalStore(subscribe, about.offer?.getSnapshot ?? NO_OFFER);
	const progress = React.useSyncExternalStore(subscribe, about.offer?.getProgress ?? NO_PROGRESS);
	const waiting = offer?.kind === 'available' || offer?.kind === 'client' ? offer : null;
	const updateNotes = useUpdateNotes(about.offer, about.version, waiting?.version);
	const versions = notes.kind === 'read' ? notes.versions : [];
	const running =
		about.version === null
			? []
			: selectUpdatedNotes(versions, { since: about.updatedFrom ?? null, version: about.version });
	// A build whose own version has no notes, as one between two releases, shows the newest there are.
	const shown = running.length > 0 ? running : versions.slice(0, 1);
	const number = shown[0]?.version;
	return (
		<SettingsChildPage title={intl.formatMessage(releaseNotesMessages.title)} onBack={onBack}>
			{waiting === null ? null : (
				<ReleaseVersion
					control={
						<ClientUpdateButton updating={progress?.kind === 'running'} onUpdate={about.update} />
					}
					mark={
						describeProgress(intl, progress, waiting) ??
						intl.formatMessage(releaseNotesMessages.versionWaiting)
					}
					notes={updateNotes}
					version={waiting.version}
				/>
			)}
			{number === undefined ? null : (
				<ReleaseVersion
					mark={
						number === about.version
							? intl.formatMessage(releaseNotesMessages.versionRunning)
							: undefined
					}
					notes={shown}
					version={number}
				/>
			)}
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
