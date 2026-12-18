import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	agentConversationMessages,
	useOrchbeeIntl,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type {
	ConversationError,
	ConversationErrorCause,
} from '../../../../../agent-conversation-model';
import { CONVERSATION_LIMITS, type ErrorRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { agentName } from '../../utils/agentName';
import { FoldedText } from '../folded-text/FoldedText';
import styles from './ErrorCard.module.css';

interface ErrorCardProps {
	readonly row: ErrorRow;
}

const TITLES: Readonly<Record<ConversationErrorCause, MessageDescriptor>> = {
	account: agentConversationMessages.errorAccount,
	'cut-off': agentConversationMessages.errorCutOff,
	other: agentConversationMessages.errorTitle,
	refused: agentConversationMessages.errorRefused,
	server: agentConversationMessages.errorServer,
	'sign-in': agentConversationMessages.errorSignIn,
	'too-long': agentConversationMessages.errorTooLong,
	'usage-limit': agentConversationMessages.errorUsageLimit,
};

const CURRENT_DAY = new Date().toDateString();

/** What the person can do, or when it will right itself; null where only the Agent's words tell. */
function nextStep(intl: IntlShape, error: ConversationError): string | null {
	switch (error.cause) {
		case 'usage-limit': {
			if (error.resetsAt === null) return null;
			const time =
				new Date(error.resetsAt).toDateString() === CURRENT_DAY
					? intl.formatTime(error.resetsAt, { hour: 'numeric', minute: '2-digit' })
					: intl.formatDate(error.resetsAt, {
							day: 'numeric',
							hour: 'numeric',
							minute: '2-digit',
							month: 'short',
						});
			return intl.formatMessage(agentConversationMessages.errorResetsAt, { time });
		}
		case 'server':
			return intl.formatMessage(agentConversationMessages.errorSendAgain);
		case 'sign-in':
			return intl.formatMessage(agentConversationMessages.errorSignInNext);
		case 'cut-off':
			return intl.formatMessage(agentConversationMessages.errorContinue);
		case 'account':
		case 'other':
		case 'refused':
		case 'too-long':
			return null;
	}
}

/**
 * An error that stopped the Agent, in a card that says what happened, whether it rights itself and
 * what the person can do. A conversation too long for the model offers, while it ends there, to have
 * the Agent compact what came before. The Agent's own words fold under it; where they are all that
 * tells what happened, they show.
 */
export function ErrorCard({ row }: ErrorCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { actions, source, toggle } = useConversationView();
	const { error } = row;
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
	const next = nextStep(intl, error);
	// An error of no kind we know, or of an account, says what happened only in the Agent's words.
	const wordsShown = error.cause === 'other' || error.cause === 'account';
	const words = (
		<FoldedText lines={CONVERSATION_LIMITS.messageLines} part='all' row={row} text={error.text} />
	);
	return (
		<div className={styles['root']}>
			<p className={styles['title']}>
				<ProductIcon name='error' size='menu-leading' />
				{intl.formatMessage(TITLES[error.cause])}
			</p>
			{next === null ? null : <p className={styles['next']}>{next}</p>}
			{ask === undefined ? null : (
				<>
					<Button
						className={styles['action']}
						size='xs'
						type='button'
						variant='secondary'
						onClick={compact}
					>
						{intl.formatMessage(agentConversationMessages.compact)}
					</Button>
					{notCompacted === null ? null : (
						<p className={styles['next']} role='alert'>
							{notCompacted}
						</p>
					)}
				</>
			)}
			{wordsShown ? (
				<div className={styles['text']}>{words}</div>
			) : (
				<>
					<button
						aria-expanded={row.open}
						className={styles['toggle']}
						type='button'
						onClick={() => toggle(row, !row.open)}
					>
						{intl.formatMessage(agentConversationMessages.errorOwnWords, {
							agent: agentName(intl, source),
						})}
						<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
					</button>
					{row.open ? <div className={styles['text']}>{words}</div> : null}
				</>
			)}
		</div>
	);
}
