import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	agentConversationMessages,
	useOrchbeeIntl,
	type IntlShape,
} from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type { ConversationError } from '../../../../../agent-conversation-model';
import { CONVERSATION_LIMITS, type ErrorRow } from '../../../../../agent-conversation-policy';
import { AgentStateGlyph } from '../../../../../agent-state-glyph';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useHasPassed } from '../../hooks/useHasPassed';
import { agentName } from '../../utils/agentName';
import { errorSummary, toldByWords } from '../../utils/error-summary';
import { resetTime } from '../../utils/resetTime';
import { FoldedText } from '../folded-text/FoldedText';
import { ResumeButton } from '../resume-button/ResumeButton';
import styles from './ErrorNotice.module.css';

interface ErrorNoticeProps {
	readonly row: ErrorRow;
}

const messages = agentConversationMessages;

interface NextSteps {
	/** Whether each of the Agent's models has a limit of its own, so that another may still go. */
	readonly limitPerModel: boolean;
	/** Whether the time a used-up quota was to be back at is over. */
	readonly reset: boolean;
	/** Whether a button of the notice sends, which says itself what it does. */
	readonly sends: boolean;
	readonly today: number;
}

/**
 * What the person can do and when it rights itself, a sentence each, while that is still to do; none
 * where only the Agent's words tell.
 */
function nextSteps(
	intl: IntlShape,
	{ cause, resetsAt }: ConversationError,
	{ limitPerModel, reset, sends, today }: NextSteps,
): string[] {
	const again = sends ? [] : [intl.formatMessage(messages.errorSendAgain)];
	switch (cause) {
		case 'usage-limit': {
			if (reset) return [intl.formatMessage(messages.errorResetSince)];
			const steps: string[] = [];
			if (resetsAt !== null) {
				const { time } = resetTime(intl, resetsAt, today);
				steps.push(intl.formatMessage(messages.errorResetsAt, { time }));
			}
			if (limitPerModel) steps.push(intl.formatMessage(messages.errorSwitchModel));
			return steps;
		}
		case 'network':
			return [intl.formatMessage(messages.errorNetworkNext), ...again];
		case 'server':
			return again;
		case 'sign-in':
			return [intl.formatMessage(messages.errorSignInNext)];
		case 'cut-off':
			return sends ? [] : [intl.formatMessage(messages.errorContinue)];
		case 'account':
		case 'other':
		case 'refused':
		case 'too-long':
			return [];
	}
}

/**
 * An error that stopped the Agent: under the red hexagon the Agent's row shows, what happened, how
 * often the Agent tried, whether it rights itself and what the person can do. While the conversation ends there, a button
 * sends the message again, or has the Agent go on with what it had begun, and a conversation too long
 * for the model offers to have the Agent compact what came before. The Agent's own words fold under
 * it; where they are all that tells what happened, they show.
 */
export function ErrorNotice({ row }: ErrorNoticeProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { actions, source, today, toggle } = useConversationView();
	const { error, resume, tries } = row;
	const reset = useHasPassed(row.last ? error.resetsAt : null);
	const [notCompacted, setNotCompacted] = useState<string | null>(null);
	const ask = error.cause === 'too-long' && row.last ? actions.compact : undefined;
	const compact = useMemoizedFn(() => {
		if (ask === undefined) return;
		setNotCompacted(null);
		const failed = (reason: string | null): void => {
			const text = intl.formatMessage(agentConversationComposerMessages.compactFailed);
			setNotCompacted(
				reason === null
					? text
					: intl.formatMessage(agentConversationComposerMessages.withReason, { reason, text }),
			);
		};
		ask()
			.then((result) => {
				if (result.kind === 'failed') failed(result.reason);
			})
			.catch(() => failed(null));
	});
	// The same again would only be declined, or be too long, again.
	const sends =
		resume !== null &&
		actions.send !== undefined &&
		error.cause !== 'refused' &&
		error.cause !== 'too-long';
	const limitPerModel = source === 'antigravity';
	const said = row.last ? nextSteps(intl, error, { limitPerModel, reset, sends, today }) : [];
	if (tries > 1) said.unshift(intl.formatMessage(messages.errorTries, { count: tries }));
	const wordsShown = toldByWords(error.cause);
	const words = (
		<FoldedText lines={CONVERSATION_LIMITS.messageLines} part='all' row={row} text={error.text} />
	);
	return (
		<div className={styles['root']}>
			<p className={styles['title']}>
				<span className={styles['sign']}>
					<AgentStateGlyph status={{ shape: 'hex', tone: 'danger' }} />
				</span>
				{errorSummary(intl, error.cause)}
			</p>
			{said.length === 0 ? null : (
				<p className={styles['next']}>
					{said.map((sentence) => (
						<span key={sentence}>{sentence}</span>
					))}
				</p>
			)}
			{wordsShown ? <div className={styles['text']}>{words}</div> : null}
			{sends ? (
				<span className={styles['action']}>
					<ResumeButton resume={resume} />
				</span>
			) : null}
			{ask === undefined ? null : (
				<>
					<Button
						className={styles['action']}
						size='xs'
						type='button'
						variant='secondary'
						onClick={compact}
					>
						{intl.formatMessage(messages.compact)}
					</Button>
					{notCompacted === null ? null : (
						<p className={styles['next']} role='alert'>
							{notCompacted}
						</p>
					)}
				</>
			)}
			{wordsShown ? null : (
				<>
					<button
						aria-expanded={row.open}
						className={styles['toggle']}
						type='button'
						onClick={() => toggle(row, !row.open)}
					>
						{intl.formatMessage(messages.errorOwnWords, { agent: agentName(intl, source) })}
						<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
					</button>
					{row.open ? <div className={styles['text']}>{words}</div> : null}
				</>
			)}
		</div>
	);
}
