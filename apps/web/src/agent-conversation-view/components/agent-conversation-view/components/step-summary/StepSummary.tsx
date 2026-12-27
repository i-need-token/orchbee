import { agentConversationMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import { Fragment, type ReactNode } from 'react';

import type { FoldCategory, StepCounts } from '../../../../../agent-conversation-policy';

interface StepSummaryProps {
	readonly counts: StepCounts;
}

const PHRASES: Readonly<Record<FoldCategory, MessageDescriptor>> = {
	change: agentConversationMessages.summaryChange,
	message: agentConversationMessages.summaryMessage,
	read: agentConversationMessages.summaryRead,
	run: agentConversationMessages.summaryRun,
	search: agentConversationMessages.summarySearch,
	subagent: agentConversationMessages.summarySubagent,
	tool: agentConversationMessages.summaryTool,
	wait: agentConversationMessages.summaryWait,
	web: agentConversationMessages.summaryWeb,
};

/** What the line says of files that none of the steps read or changed as it was to. */
const UNDONE: Readonly<Partial<Record<FoldCategory, MessageDescriptor>>> = {
	change: agentConversationMessages.summaryChangeFailed,
	read: agentConversationMessages.summaryReadFailed,
};

/** The verb that starts the line, which reads as the rest of it does. */
function verb(chunks: ReactNode[]): ReactNode {
	return <Fragment key='verb'>{chunks}</Fragment>;
}

/**
 * What steps that came one after another did, counted by kind in the order the kinds came: "Explored
 * 2 files, ran 1 command, 1 failed". It names nothing they acted on, so all of it is as quiet as a
 * step's verb.
 */
export function StepSummary({ counts }: StepSummaryProps): ReactNode {
	const intl = useOrchbeeIntl();
	const phrases: ReactNode[] = counts.counts.map(({ category, count, failed, undone }, index) => {
		const phrase = intl.formatMessage((undone ? UNDONE[category] : null) ?? PHRASES[category], {
			count,
			first: index === 0 ? 'yes' : 'no',
			verb,
		});
		return failed > 0
			? intl.formatMessage(agentConversationMessages.failedCount, { count: failed, text: phrase })
			: phrase;
	});
	if (counts.otherSteps > 0) {
		phrases.push(
			intl.formatMessage(agentConversationMessages.summaryOther, {
				count: counts.otherSteps,
				first: phrases.length === 0 ? 'yes' : 'no',
				verb,
			}),
		);
	}
	const separator = intl.formatMessage(agentConversationMessages.listSeparator);
	return phrases.map((phrase, index) => (
		// The phrases keep their order, one for each kind the steps came in.
		<Fragment key={index}>
			{index === 0 ? null : separator}
			{phrase}
		</Fragment>
	));
}
