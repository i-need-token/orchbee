import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './LatestButton.module.css';

interface LatestButtonProps {
	/** Whether something came after the person scrolled away from the end. */
	readonly fresh: boolean;
	readonly onClick: () => void;
}

/**
 * The way back to the end of a conversation scrolled away from it, which follows the latest again:
 * a round button with an arrow down, named in its tooltip; a dot on it tells that something came
 * meanwhile.
 */
export function LatestButton({ fresh, onClick }: LatestButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	const label = intl.formatMessage(
		fresh ? agentConversationMessages.latestJumpNew : agentConversationMessages.latestJump,
	);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button aria-label={label} className={styles['root']} type='button' onClick={onClick} />
				}
			>
				<ProductIcon name='arrow-down' size='menu-leading' />
				{fresh ? <span aria-hidden className={styles['dot']} /> : null}
			</TooltipTrigger>
			<TooltipContent side='top'>{label}</TooltipContent>
		</Tooltip>
	);
}
