import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { AgentPageStep } from '../../../../../../../../../agent-conversation-model';
import type {
	ConversationActions,
	UnreadAgentScreen,
} from '../../../../../../../../agent-conversation-view-ports';
import { usePageSteps } from '../../hooks/usePageSteps';
import styles from './UnreadPage.module.css';

interface UnreadPageProps {
	/** The Agent's name, as the product writes it. */
	readonly agent: string;
	readonly act: ConversationActions['actOnPage'];
	readonly shown: UnreadAgentScreen;
	/** Stops the turn the screen holds up; null while the Agent rests. */
	readonly stop: ConversationActions['stop'] | null;
}

const messages = agentConversationPageMessages;

/**
 * Stands for a screen of the Agent's that nothing here can read, and takes no messages while it
 * shows: what that means, and the way out of it. During a turn such a screen may ask something that
 * cannot be answered from here, and only the end of the turn takes it away. A subagent's request that
 * cannot be read has no way out but the time after which the Agent drops it.
 */
export function UnreadPage({ act, agent, shown, stop }: UnreadPageProps): ReactNode {
	const intl = useOrchbeeIntl();
	const leave = useMemoizedFn((step: AgentPageStep) => (stop === null ? act(step) : stop()));
	const { run, slow, trouble } = usePageSteps(leave, '');
	if (shown === 'request') {
		return (
			<section className={styles['card']} data-card=''>
				<div className={styles['words']} role='status'>
					<h3 className={styles['title']}>{intl.formatMessage(messages.unreadRequest)}</h3>
					<p className={styles['said']}>{intl.formatMessage(messages.unreadRequestBody)}</p>
				</div>
			</section>
		);
	}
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
		<section className={styles['card']} data-card=''>
			<div className={styles['words']}>
				<h3 className={styles['title']}>{intl.formatMessage(messages.unread, { agent })}</h3>
				<p className={styles['said']}>
					{intl.formatMessage(stop === null ? messages.unreadBody : messages.unreadWorking, {
						agent,
					})}
				</p>
				<p aria-live='polite' className={styles['status']}>
					{status}
				</p>
			</div>
			<Button size='sm' variant='secondary' onClick={() => run({ kind: 'close' })}>
				{intl.formatMessage(stop === null ? messages.unreadClose : messages.unreadStop)}
			</Button>
		</section>
	);
}
