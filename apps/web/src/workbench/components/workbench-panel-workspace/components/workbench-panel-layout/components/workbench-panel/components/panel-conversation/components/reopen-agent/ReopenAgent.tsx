import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	agentConversationNavigationMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type { WorkbenchConversationShown } from '../../../../../../../../../../model/WorkbenchConversationSessions';
import { ConversationBusyIcon } from '../../../conversation-busy-icon/ConversationBusyIcon';
import styles from './ReopenAgent.module.css';

interface ReopenAgentProps {
	/** The Agent's name as the product gives it. */
	readonly agent: string;
	readonly shown: Extract<WorkbenchConversationShown, { kind: 'exited' }>;
}

const messages = agentConversationNavigationMessages;

/**
 * The way on where an Agent exited while the window had none of its conversations open: a button that
 * opens the Agent again in the conversation it was in last, and why that did not work where it did not.
 */
export function ReopenAgent({ agent, shown }: ReopenAgentProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [failure, setFailure] = useState<string | null>(null);
	const { conversationId, module, opening, reopening } = shown;
	const reopen = useMemoizedFn(() => {
		const failed = (reason: string | null): void => {
			const text = intl.formatMessage(
				conversationId === null
					? messages.openAgentAgainFailed
					: messages.continueConversationFailed,
				{ agent },
			);
			setFailure(
				reason === null
					? text
					: intl.formatMessage(agentConversationComposerMessages.withReason, { reason, text }),
			);
		};
		setFailure(null);
		reopening
			.here()
			.then((result) => {
				if (result.kind === 'refused') failed(module.reopenRefusalText(intl, result.reason, agent));
			})
			.catch(() => failed(null));
	});
	return (
		<>
			{/* It keeps the keys while the Agent starts, which the conversation takes over from it. */}
			<Button
				aria-disabled={opening ? true : undefined}
				size='sm'
				variant='outline'
				onClick={opening ? undefined : reopen}
			>
				{opening ? <ConversationBusyIcon /> : null}
				{intl.formatMessage(
					conversationId === null ? messages.openAgentAgain : messages.continueConversation,
					{ agent },
				)}
			</Button>
			{failure === null ? null : (
				<p className={styles['failure']} role='alert'>
					{failure}
				</p>
			)}
		</>
	);
}
