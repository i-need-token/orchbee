import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { ownWords } from '../../../../../../../../../agent-conversation-model';
import { CONVERSATION_LIMITS } from '../../../../../../../../../agent-conversation-policy';
import type { MarkdownMessageFolding } from '../../../../../../../../../markdown-preview';
import type { ConversationEarlier } from '../../../../../../../../agent-conversation-view-ports';
import { ConversationViewContext } from '../../../../../../contexts/conversation-view-context';
import { lastActiveWords } from '../../utils/lastActiveWords';
import styles from './ConversationEnd.module.css';

interface ConversationEndProps {
	readonly conversation: ConversationEarlier;
	readonly now: number;
}

/** A long code block or table of the answer goes on past the card's end, so nothing unfolds in it. */
const FOLDED: MarkdownMessageFolding = {
	codeLines: CONVERSATION_LIMITS.codeBlockLines,
	open: new Set(),
	tableRows: CONVERSATION_LIMITS.tableRows,
	toggle: () => undefined,
};

/**
 * How a conversation ended, for the person to know it again: its whole title, their last message in
 * its bubble, how the Agent's answer starts, as the conversation draws both, and when that was. An
 * answer that goes on fades out.
 */
export function ConversationEnd({ conversation, now }: ConversationEndProps): ReactNode {
	const intl = useOrchbeeIntl();
	// The view tells nothing before its Markdown loaded.
	const view = useContext(ConversationViewContext);
	const answerPart = useRef<HTMLDivElement>(null);
	const [goesOn, setGoesOn] = useState(false);
	const { last, lastActive, title } = conversation;
	const answer = last?.answer ?? null;
	const message = last?.message ?? null;
	useLayoutEffect(() => {
		const part = answerPart.current;
		setGoesOn(part !== null && part.scrollHeight > part.clientHeight);
	}, [answer]);
	const Markdown = view?.markdown ?? null;
	return (
		<div className={styles['root']}>
			<p className={styles['title']} dir='auto'>
				{title ?? intl.formatMessage(agentConversationNavigationMessages.earlierUntitled)}
			</p>
			{message === null ? null : (
				<div className={styles['bubble']} dir='auto'>
					<p className={styles['message']}>{ownWords(message).trim()}</p>
				</div>
			)}
			{answer === null ? null : (
				<div
					ref={answerPart}
					className={styles['answer']}
					data-goes-on={goesOn ? '' : undefined}
					dir='auto'
				>
					{view === null || Markdown === null ? (
						<p className={styles['plain']}>{answer}</p>
					) : (
						<Markdown
							folding={FOLDED}
							inCard
							ports={view.messagePorts}
							small
							text={answer}
							writing={false}
						/>
					)}
				</div>
			)}
			<p className={styles['when']}>{lastActiveWords(intl, lastActive, now)}</p>
		</div>
	);
}
