import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { FormEvent, KeyboardEvent, ReactNode, Ref } from 'react';

import type { ConversationRequestOrigin } from '../../../../../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../../../../../agent-conversation-policy';
import type { SeenToEnd } from '../../hooks/useSeenToEnd';
import type { RequestDraft } from '../../types/request-draft';
import { RequestStatus } from '../request-status/RequestStatus';
import styles from './RequestCard.module.css';

interface RequestCardProps {
	readonly cardRef?: Ref<HTMLFormElement>;
	/** The request's name for assistive technology. */
	readonly label: string;
	/** Which of several requests shows, with the way to the others; null for one alone. */
	readonly pager: ReactNode;
	readonly origin: ConversationRequestOrigin;
	readonly revealItem: (itemId: string) => void;
	/** Above the content, below the title: such as a tab for each question. */
	readonly top: ReactNode;
	/** The request in a line, as a question; null where its content starts with it. */
	readonly title: ReactNode;
	readonly seen: SeenToEnd;
	/** What there is to decide on, which scrolls where the card would grow too tall. */
	readonly children: ReactNode;
	/** What the footer offers once all of the content has been in sight; null for nothing. */
	readonly actions: ReactNode;
	/** What the footer says while no answer is on its way or turned back, such as what is left to answer. */
	readonly note: ReactNode;
	/** Whether an answer is on its way, which the footer says and assistive technology hears. */
	readonly busy: boolean;
	/** Why the last answer did not reach the Agent, which the footer says. */
	readonly failure: RequestDraft['failure'];
	readonly onKeyDown: (event: KeyboardEvent<HTMLFormElement>) => void;
	readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

/**
 * A request in a card with the yellow bar of what waits for the person: which of several it is,
 * the subagent it came from with the way to that subagent, its title, and its content, which scrolls
 * once the card reaches three fifths of the view's height. Its footer offers what to do only once
 * the content's end has been in sight, and until then the way down to it.
 */
export function RequestCard({
	actions,
	busy,
	cardRef,
	children,
	failure,
	label,
	note,
	onKeyDown,
	onSubmit,
	origin,
	pager,
	revealItem,
	seen,
	title,
	top,
}: RequestCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	let from: ReactNode = null;
	if (origin.kind === 'subagent') {
		const name =
			origin.name === null
				? intl.formatMessage(agentConversationRequestsMessages.originSubagentUnnamed)
				: intl.formatMessage(agentConversationRequestsMessages.originSubagent, {
						name: withoutDirectionControls(origin.name),
					});
		const { stepId } = origin;
		from =
			stepId === null ? (
				<span className={styles['origin']}>{name}</span>
			) : (
				<button className={styles['source']} type='button' onClick={() => revealItem(stepId)}>
					{name}
				</button>
			);
	}
	const offered = seen.seen ? (
		actions
	) : (
		<Button size='sm' type='button' variant='secondary' onClick={seen.scrollToEnd}>
			{intl.formatMessage(agentConversationRequestsMessages.scrollToEnd)}
		</Button>
	);
	return (
		<form
			ref={cardRef}
			aria-busy={busy}
			aria-label={label}
			className={styles['card']}
			data-card=''
			noValidate
			onKeyDown={onKeyDown}
			onSubmit={onSubmit}
		>
			{pager === null && from === null && title === null && top === null ? null : (
				<div className={styles['head']}>
					{pager}
					{from}
					{title === null ? null : <h3 className={styles['title']}>{title}</h3>}
					{top}
				</div>
			)}
			<div ref={seen.body} className={styles['body']}>
				{children}
				<div ref={seen.end} className={styles['end']} />
			</div>
			{offered === null && !busy && failure === null && note === null ? null : (
				<div className={styles['foot']}>
					<div aria-live='polite' className={styles['status']}>
						{busy || failure !== null ? <RequestStatus busy={busy} failure={failure} /> : note}
					</div>
					{offered}
				</div>
			)}
		</form>
	);
}
