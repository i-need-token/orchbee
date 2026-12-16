import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './AskedLine.module.css';

interface AskedLineProps {
	/** How many questions the Agent asked without stopping and still takes answers to. */
	readonly count: number;
	readonly open: boolean;
	readonly onToggle: () => void;
}

/**
 * The line that says how many questions the Agent asked without stopping to wait, which opens to
 * answer them and never opens by itself.
 */
export function AskedLine({ count, onToggle, open }: AskedLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<button
			aria-expanded={open}
			className={styles['line']}
			data-asked-line=''
			type='button'
			onClick={onToggle}
		>
			<ProductIcon name='question' size='menu-leading' />
			<span className={styles['text']}>
				{intl.formatMessage(agentConversationRequestsMessages.asyncLine, { count })}
			</span>
			<ProductIcon name={open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
		</button>
	);
}
