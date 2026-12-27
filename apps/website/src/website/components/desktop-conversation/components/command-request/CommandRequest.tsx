import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { ProductIcon } from '../../../product-icon/ProductIcon';
import { StateGlyph } from '../../../state-glyph/StateGlyph';
import styles from './CommandRequest.module.css';

/** The box under a conversation while its Agent asks to run a command: the state that waits for the
 * person, the question, the command, and the answers, the yes with the menu of what goes further. */
export function CommandRequest({ command }: { command: string }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['box']}>
			<span className={styles['title']}>
				<span className={styles['sign']}>
					<StateGlyph state='attention' host='desktop' />
				</span>
				{t(agentConversationRequestsMessages.titleRun)}
			</span>
			<span className={styles['details']}>
				<code className={styles['command']}>{command}</code>
			</span>
			<span className={styles['answers']}>
				<span className={styles['button']}>
					{t(agentConversationRequestsMessages.optionDecline)}
				</span>
				<span className={styles['yes']}>
					<span className={styles['button']} data-primary=''>
						{t(agentConversationRequestsMessages.optionAllowOnce)}
					</span>
					<span className={styles['menu']}>
						<ProductIcon name='chevron-down' />
					</span>
				</span>
			</span>
		</div>
	);
}
