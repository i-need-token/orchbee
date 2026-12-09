import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { WorkbenchAgentConfirmationAnswer } from '../../types/workbench-agent-confirmations';
import { WorkbenchStatusOffer } from '../workbench-status-offer/WorkbenchStatusOffer';

interface WorkbenchAgentConfirmationOfferProps {
	/** The product name of the Agent the offer is about. */
	readonly agentLabel: string;
	readonly onAnswer: (answer: WorkbenchAgentConfirmationAnswer) => void;
}

/**
 * The Server's offer to answer one Agent's routine confirmations, with its three answers, where
 * Workbench notices show. It stays until an answer or until the Server withdraws it; the TUI shows
 * the same question on its status line and the answers in a menu.
 */
export function WorkbenchAgentConfirmationOffer({
	agentLabel,
	onAnswer,
}: WorkbenchAgentConfirmationOfferProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<WorkbenchStatusOffer
			answers={[
				['run', intl.formatMessage(workbenchMessages.agentConfirmationRun)],
				[
					'agent-type',
					intl.formatMessage(workbenchMessages.agentConfirmationAgentType, { agent: agentLabel }),
				],
				['no', intl.formatMessage(workbenchMessages.agentConfirmationNo)],
			]}
			message={intl.formatMessage(workbenchMessages.agentConfirmationOffer, { agent: agentLabel })}
			onAnswer={onAnswer}
		/>
	);
}
