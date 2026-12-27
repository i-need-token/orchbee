import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './ClientUpdateButton.module.css';

interface ClientUpdateButtonProps {
	readonly onUpdate: () => void;
	/** Whether the update is under way, which takes no other press. */
	readonly updating: boolean;
}

/** Update, which keeps its place and the focus from the press until the window switched. */
export function ClientUpdateButton({
	onUpdate,
	updating,
}: ClientUpdateButtonProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<Button
			className={styles['root']}
			data-client-update
			disabled={updating}
			focusableWhenDisabled
			size='sm'
			type='button'
			onClick={onUpdate}
		>
			{intl.formatMessage(workbenchMessages.update)}
		</Button>
	);
}
