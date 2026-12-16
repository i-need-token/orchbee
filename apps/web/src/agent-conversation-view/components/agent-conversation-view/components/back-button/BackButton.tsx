import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './BackButton.module.css';

interface BackButtonProps {
	readonly onClick: () => void;
}

/** The way back to where the person read before they jumped, beside the way to the latest. */
export function BackButton({ onClick }: BackButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<button className={styles['root']} type='button' onClick={onClick}>
			<ProductIcon name='history' size='menu-leading' />
			<span>{intl.formatMessage(agentConversationNavigationMessages.backToPlace)}</span>
		</button>
	);
}
