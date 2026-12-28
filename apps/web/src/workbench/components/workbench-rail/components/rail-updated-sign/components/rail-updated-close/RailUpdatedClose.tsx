import { releaseNotesMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import { useReadCard } from './hooks/useReadCard';

interface RailUpdatedCloseProps {
	readonly onClose: () => void;
}

/**
 * Closes the news of an update for good. A card that was read closes it the same way as it goes, so
 * nobody has to press this.
 */
export function RailUpdatedClose({ onClose }: RailUpdatedCloseProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	useReadCard(onClose);
	return (
		<Button size='sm' type='button' variant='outline' onClick={onClose}>
			{intl.formatMessage(releaseNotesMessages.close)}
		</Button>
	);
}
