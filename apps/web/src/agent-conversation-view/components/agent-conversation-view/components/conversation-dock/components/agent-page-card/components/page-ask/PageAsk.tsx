import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { AgentPageAsk } from '../../../../../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../../../../../agent-conversation-policy';
import { useArmed } from '../../../../hooks/useArmed';
import { askWords } from '../../utils/page-words';
import styles from './PageAsk.module.css';

interface PageAskProps {
	readonly ask: AgentPageAsk;
	/** Whether an answer is on its way already, which another one never overtakes. */
	readonly busy: boolean;
	readonly onAnswer: (key: string) => void;
}

const messages = agentConversationPageMessages;

/**
 * What a page of the Agent's asks before it goes on, in place of what the page holds: the question
 * and its two answers, the one that changes nothing first, where focus lands.
 */
export function PageAsk({ ask, busy, onAnswer }: PageAskProps): ReactNode {
	const intl = useOrchbeeIntl();
	const armed = useArmed(`${ask.question}\n${ask.about ?? ''}`);
	const words = askWords(ask.question);
	const name = ask.about === null ? '' : withoutDirectionControls(ask.about);
	let question = ask.question;
	if (words !== null) question = intl.formatMessage(words.question, { name });
	else if (name !== '') question = intl.formatMessage(messages.askAbout, { name, question });
	const answer = (key: string): void => {
		if (armed() && !busy) onAnswer(key);
	};
	return (
		<div className={styles['ask']}>
			<p className={styles['question']} dir='auto'>
				{question}
			</p>
			<div className={styles['answers']}>
				<Button data-page-ask='' size='sm' variant='secondary' onClick={() => answer(ask.no)}>
					{intl.formatMessage(words?.no ?? messages.askNo)}
				</Button>
				<Button
					size='sm'
					variant={words?.destructive === true ? 'destructive' : 'default'}
					onClick={() => answer(ask.yes)}
				>
					{intl.formatMessage(words?.yes ?? messages.askYes)}
				</Button>
			</div>
		</div>
	);
}
