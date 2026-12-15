import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { CONVERSATION_LIMITS } from '../../../../conversation-display-policy';
import type { ErrorRow } from '../../../../conversation-rows';
import { FoldedText } from '../folded-text/FoldedText';
import styles from './ErrorCard.module.css';

interface ErrorCardProps {
	readonly row: ErrorRow;
}

/** An error that stopped the Agent, with the Agent's own words under it. */
export function ErrorCard({ row }: ErrorCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<p className={styles['title']}>
				<ProductIcon name='error' size='menu-leading' />
				{intl.formatMessage(agentConversationMessages.errorTitle)}
			</p>
			<div className={styles['text']}>
				<FoldedText
					lines={CONVERSATION_LIMITS.messageLines}
					part='all'
					row={row}
					text={row.error.text}
				/>
			</div>
		</div>
	);
}
