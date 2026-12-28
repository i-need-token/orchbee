import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { ClientPicture } from '../client-picture/ClientPicture';
import { FeatureCard } from '../feature-card/FeatureCard';
import styles from './ConversationPictures.module.css';

/** An Agent as a conversation: the client's whole window with everything a conversation shows at once,
 * and three of its cards from close up, which only show while the Agent waits for the person. */
export function ConversationPictures(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['pictures']}>
			<div className={styles['window']}>
				<ClientPicture name='conversation' label={t(messages.conversationPicture)} />
			</div>
			<FeatureCard
				name='plan'
				title={t(messages.planTitle)}
				lead={t(messages.planLead)}
				picture={t(messages.planPicture)}
			/>
			<FeatureCard
				name='question'
				title={t(messages.questionTitle)}
				lead={t(messages.questionLead)}
				picture={t(messages.questionPicture)}
			/>
			<FeatureCard
				name='model'
				title={t(messages.modelTitle)}
				lead={t(messages.modelLead)}
				picture={t(messages.modelPicture)}
			/>
		</div>
	);
}
