import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { AgentPageAsk } from '../../../../../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../../../../../agent-conversation-policy';
import { askWords } from '../../utils/page-words';
import { PageQuestion } from '../page-question/PageQuestion';

interface PageAskProps {
	readonly ask: AgentPageAsk;
	/** Whether anything the person did on the page is still under way. */
	readonly busy: boolean;
	readonly onAnswer: (key: string) => void;
}

const messages = agentConversationPageMessages;

/** What a page of the Agent's asks before it goes on, in Orchbee's words where it has some. */
export function PageAsk({ ask, busy, onAnswer }: PageAskProps): ReactNode {
	const intl = useOrchbeeIntl();
	const words = askWords(ask.question);
	const name = ask.about === null ? '' : withoutDirectionControls(ask.about);
	let question = ask.question;
	if (words !== null) question = intl.formatMessage(words.question, { name });
	else if (name !== '') question = intl.formatMessage(messages.askAbout, { name, question });
	return (
		<PageQuestion
			busy={busy}
			destructive={words?.destructive === true}
			id={`${ask.question}\n${ask.about ?? ''}`}
			no={intl.formatMessage(words?.no ?? messages.askNo)}
			question={question}
			yes={intl.formatMessage(words?.yes ?? messages.askYes)}
			onAnswer={(yes) => onAnswer(yes ? ask.yes : ask.no)}
		/>
	);
}
