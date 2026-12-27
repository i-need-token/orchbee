import { releaseNotesMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import { ReleaseNotesList, useReleaseNotes } from '../../../../../release-notes';
import type { TerminalSettingsAbout } from '../../../../types/terminal-settings-surface';
import { SettingsChildPage } from '../../../settings-child-page/SettingsChildPage';
import styles from './ReleaseNotesPage.module.css';

interface ReleaseNotesPageProps {
	readonly about: TerminalSettingsAbout;
	readonly onBack: () => void;
}

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;
const NO_OFFER = (): null => null;

/**
 * What each version changed, a page of About. A newer version that waits stands first, with the
 * same Update as About's.
 */
export function ReleaseNotesPage({ about, onBack }: ReleaseNotesPageProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const notes = useReleaseNotes();
	const offer = React.useSyncExternalStore(
		about.offer?.subscribe ?? NO_SUBSCRIPTION,
		about.offer?.getSnapshot ?? NO_OFFER,
	);
	return (
		<SettingsChildPage title={intl.formatMessage(releaseNotesMessages.title)} onBack={onBack}>
			<ReleaseNotesList
				running={about.version}
				versions={notes.kind === 'read' ? notes.versions : []}
				waiting={
					offer?.kind === 'client'
						? {
								control: (
									<Button size='sm' type='button' onClick={about.update}>
										{intl.formatMessage(workbenchMessages.update)}
									</Button>
								),
								version: offer.version,
							}
						: undefined
				}
			/>
			{notes.kind === 'failed' ? (
				<p className={styles['failure']} role='status'>
					{intl.formatMessage(releaseNotesMessages.unreadable)}
				</p>
			) : null}
		</SettingsChildPage>
	);
}
