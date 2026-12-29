import { releaseNotesMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import { SettingsRow } from '../../../settings-row/SettingsRow';

interface ReleaseNotesRowProps {
	readonly onOpen: () => void;
}

/** What's new, whose button opens the page of what the version that runs changed. */
export function ReleaseNotesRow({ onOpen }: ReleaseNotesRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const label = intl.formatMessage(releaseNotesMessages.title);
	const open = intl.formatMessage(releaseNotesMessages.aboutOpen);
	return (
		<SettingsRow
			description={intl.formatMessage(releaseNotesMessages.aboutDescription)}
			label={label}
			query=''
		>
			<Button
				aria-label={`${open}: ${label}`}
				size='sm'
				type='button'
				variant='outline'
				onClick={onOpen}
			>
				{open}
			</Button>
		</SettingsRow>
	);
}
