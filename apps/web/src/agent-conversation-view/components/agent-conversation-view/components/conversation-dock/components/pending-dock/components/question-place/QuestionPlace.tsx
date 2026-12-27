import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { PendingQuestions } from '../../../../../../../../../agent-conversation-model';

interface QuestionPlaceProps {
	readonly position: NonNullable<PendingQuestions['questions']['position']>;
}

/** Which question of how many the card asks, where the Agent asks them one at a time. */
export function QuestionPlace({ position: { count, index } }: QuestionPlaceProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<span
			aria-label={intl.formatMessage(agentConversationRequestsMessages.questionPlace, {
				count,
				index,
			})}
			role='img'
		>
			{intl.formatMessage(agentConversationRequestsMessages.questionPosition, { count, index })}
		</span>
	);
}
