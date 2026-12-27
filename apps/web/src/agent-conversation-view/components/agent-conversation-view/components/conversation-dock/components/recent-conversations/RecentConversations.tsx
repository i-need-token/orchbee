import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useId, type ReactNode } from 'react';

import type { ConversationEarlierListing } from '../../../../types/conversation-switches';
import { formatAge } from '../../../../utils/conversation-format';
import { useEarlierConversations } from '../../hooks/useEarlierConversations';
import styles from './RecentConversations.module.css';

interface RecentConversationsProps {
	readonly list: ConversationEarlierListing;
	readonly now: () => number;
	/** Opens the list of all of them, to search. */
	readonly onShowAll: () => void;
}

const messages = agentConversationNavigationMessages;
/** How many of them show before the person asks for all. */
const SHOWN = 5;

/**
 * The last few conversations of the Agent in the folder, under the input box of a new one, to go on
 * with one of them at a press. Shows nothing while there are none, nor where they cannot be listed,
 * which the list of all of them says.
 */
export function RecentConversations({ list, now, onShowAll }: RecentConversationsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const headingId = useId();
	const { reading } = useEarlierConversations(list);
	if (reading.kind !== 'listed' || list.held !== null) return null;
	const earlier = reading.list.conversations.filter(({ id }) => id !== list.current);
	if (earlier.length === 0) return null;
	const time = now();
	return (
		<section aria-labelledby={headingId} className={styles['root']}>
			<div className={styles['head']}>
				<h3 className={styles['heading']} id={headingId}>
					{intl.formatMessage(messages.earlierLabel)}
				</h3>
				{earlier.length > SHOWN || reading.list.more ? (
					<Button className={styles['all']} size='xs' variant='ghost' onClick={onShowAll}>
						{intl.formatMessage(messages.earlierAll)}
					</Button>
				) : null}
			</div>
			<ul className={styles['list']}>
				{earlier.slice(0, SHOWN).map(({ id, lastActive, open, title }) => (
					<li key={id}>
						<button
							className={styles['row']}
							type='button'
							// One that is open already shows where it is, whose place takes the keys.
							onClick={() => {
								if (open?.show?.() !== true) list.pick(id);
							}}
						>
							<span className={styles['title']}>
								{title ?? intl.formatMessage(messages.earlierUntitled)}
							</span>
							{open === null ? null : (
								<span className={styles['fact']}>
									{intl.formatMessage(
										open.show === null ? messages.earlierOpenOutside : messages.earlierOpen,
									)}
								</span>
							)}
							<span className={styles['fact']}>{formatAge(intl, lastActive, time)}</span>
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}
