import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { TurnResume } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';

interface ResumeButtonProps {
	readonly resume: TurnResume;
}

/**
 * Has the Agent go on after a turn that did not get to its end: sends the message again that it did
 * nothing for, or tells it to carry on with what it had begun.
 */
export function ResumeButton({ resume }: ResumeButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { outbox } = useConversationView();
	const again = resume.kind === 'again';
	const send = useMemoizedFn(() => {
		outbox.send(
			resume.kind === 'again'
				? resume.text
				: intl.formatMessage(agentConversationMessages.errorCarryOnMessage),
		);
	});
	return (
		<Button size='xs' type='button' variant='secondary' onClick={send}>
			{intl.formatMessage(
				again ? agentConversationMessages.errorResend : agentConversationMessages.errorCarryOn,
			)}
		</Button>
	);
}
