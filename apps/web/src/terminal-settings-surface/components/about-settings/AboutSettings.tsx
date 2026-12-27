import type * as React from 'react';

import type { UserSettingsControl } from '../../../user-settings';
import type {
	SettingsReleaseNotesPage,
	TerminalSettingsAbout,
} from '../../types/terminal-settings-surface';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import { AboutUpdateStatus } from './components/about-update-status/AboutUpdateStatus';
import { AutomaticUpdatesRow } from './components/automatic-updates-row/AutomaticUpdatesRow';
import { ReleaseNotesPage } from './components/release-notes-page/ReleaseNotesPage';
import { ReleaseNotesRow } from './components/release-notes-row/ReleaseNotesRow';
import { RepositoryStarRow } from './components/repository-star-row/RepositoryStarRow';

interface AboutSettingsProps {
	/** Absent where this window has no version or update control to show. */
	readonly about: TerminalSettingsAbout | undefined;
	readonly query: string;
	readonly releaseNotes: SettingsReleaseNotesPage;
	readonly userSettings: UserSettingsControl;
}

/**
 * About: the version, Updates, whether new versions download by themselves, the way to what each
 * version changed and Orchbee's repository in one card. A search lists only that setting, since the
 * others are information rather than settings.
 */
export function AboutSettings({
	about,
	query,
	releaseNotes,
	userSettings,
}: AboutSettingsProps): React.ReactNode {
	const automaticUpdates = <AutomaticUpdatesRow query={query} userSettings={userSettings} />;
	if (about === undefined || query !== '') return <SettingsGroup>{automaticUpdates}</SettingsGroup>;
	return (
		<>
			<AboutUpdateStatus about={about}>
				{automaticUpdates}
				<ReleaseNotesRow onOpen={releaseNotes.open} />
				{about.starRepository === undefined ? null : (
					<RepositoryStarRow onStar={about.starRepository} />
				)}
			</AboutUpdateStatus>
			{releaseNotes.shown ? <ReleaseNotesPage about={about} onBack={releaseNotes.leave} /> : null}
		</>
	);
}
