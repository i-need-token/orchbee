import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './LatestButton.module.css';

interface LatestButtonProps {
	/** Whether something came after the person scrolled away from the end. */
	readonly fresh: boolean;
	readonly onClick: () => void;
}

/**
 * The way back to the end of a conversation scrolled away from it, which follows the latest again;
 * a dot on it tells that something came meanwhile.
 */
export function LatestButton({ fresh, onClick }: LatestButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<button
			aria-label={fresh ? intl.formatMessage(agentConversationMessages.latestJumpNew) : undefined}
			className={styles['root']}
			type='button'
			onClick={onClick}
		>
			<ProductIcon name='arrow-down' size='menu-leading' />
			<span>{intl.formatMessage(agentConversationMessages.latestJump)}</span>
			{fresh ? <span aria-hidden className={styles['dot']} /> : null}
		</button>
	);
}
