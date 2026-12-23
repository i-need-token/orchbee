import { terminalSettingsMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import { SettingsRow } from '../../../settings-row/SettingsRow';

interface RepositoryStarRowProps {
	readonly onStar: () => void;
}

/** Orchbee's repository on GitHub, whose button opens the page a star is given on. */
export function RepositoryStarRow({ onStar }: RepositoryStarRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<SettingsRow
			description={intl.formatMessage(terminalSettingsMessages.pageAboutGithubDescription)}
			label={intl.formatMessage(terminalSettingsMessages.pageAboutGithubLabel)}
			query=''
		>
			<Button size='sm' type='button' variant='outline' onClick={onStar}>
				{intl.formatMessage(workbenchMessages.starRepositoryButton)}
			</Button>
		</SettingsRow>
	);
}
