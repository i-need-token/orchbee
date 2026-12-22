import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationActions } from '../../../../../../../../agent-conversation-view-ports';
import { usePageSteps } from '../../hooks/usePageSteps';
import styles from './UnreadPage.module.css';

interface UnreadPageProps {
	/** The Agent's name, as the product writes it. */
	readonly agent: string;
	readonly act: ConversationActions['actOnPage'];
}

const messages = agentConversationPageMessages;

/**
 * Stands for a screen of the Agent's that nothing here can read, and takes no messages while it
 * shows: what that means, and the way out of it.
 */
export function UnreadPage({ act, agent }: UnreadPageProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { run, slow, trouble } = usePageSteps(act, '');
	let status: string | null = null;
	if (slow) status = intl.formatMessage(messages.working);
	else if (trouble?.kind === 'unconfirmed') status = intl.formatMessage(messages.unconfirmed);
	else if (trouble !== null) {
		status =
			trouble.reason === null
				? intl.formatMessage(messages.failedPlain)
				: intl.formatMessage(messages.failed, { reason: trouble.reason });
	}
	return (
		<section className={styles['card']}>
			<div className={styles['words']}>
				<h3 className={styles['title']}>{intl.formatMessage(messages.unread, { agent })}</h3>
				<p className={styles['said']}>{intl.formatMessage(messages.unreadBody, { agent })}</p>
				<p aria-live='polite' className={styles['status']}>
					{status}
				</p>
			</div>
			<Button size='sm' variant='secondary' onClick={() => run({ kind: 'close' })}>
				{intl.formatMessage(messages.unreadClose)}
			</Button>
		</section>
	);
}
