import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { Button } from '@orchbee/ui/components';
import { useId, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';

import type { ConversationEarlier } from '../../../../../../agent-conversation-view-ports';
import type {
	ConversationEarlierListing,
	ConversationEarlierWay,
} from '../../../../types/conversation-switches';
import { formatAge } from '../../../../utils/conversation-format';
import { useEarlierConversations } from '../../hooks/useEarlierConversations';
import { ConversationCard } from '../conversation-card/ConversationCard';
import { useConversationHover } from '../conversation-card/hooks/useConversationHover';
import styles from './RecentConversations.module.css';

interface RecentConversationsProps {
	/** The way to the list of all of them, to search; null where there is none. */
	readonly all: ConversationEarlierWay | null;
	readonly list: ConversationEarlierListing;
	readonly now: () => number;
	readonly platform: KeyboardShortcutPlatform;
}

const messages = agentConversationNavigationMessages;
/** How many of them show before the person asks for all. */
const SHOWN = 5;
/** What holds the rows, which their card stands beside. */
const HOLDER = 'section';
const NONE: readonly ConversationEarlier[] = [];

/**
 * The last few conversations of the Agent in the folder, under the input box of a new one, to go on
 * with one of them at a press, or in a new Tab with the platform's command key or the middle button.
 * Shows nothing while there are none or the Agent starts, nor where they cannot be listed, which the
 * list of all of them says.
 */
export function RecentConversations({
	all,
	list,
	now,
	platform,
}: RecentConversationsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const headingId = useId();
	const [rows, setRows] = useState<HTMLUListElement | null>(null);
	const [allButton, setAllButton] = useState<HTMLButtonElement | null>(null);
	const { reading } = useEarlierConversations(list);
	const listed = reading.kind === 'listed' ? reading.list : null;
	const conversations = listed?.conversations ?? NONE;
	const hover = useConversationHover({ holder: HOLDER, rows });
	const go = useMemoizedFn((conversation: ConversationEarlier, inTab: boolean) => {
		// One that is open already shows where it is, whose place takes the keys.
		if (conversation.open?.show?.() === true) return;
		if (inTab && list.pickInTab !== null) list.pickInTab(conversation);
		else list.pick(conversation);
	});
	const withCommand = ({ ctrlKey, metaKey }: KeyboardEvent | MouseEvent): boolean =>
		platform === 'apple' ? metaKey : ctrlKey;
	const earlier = conversations.filter(({ id }) => id !== list.current);
	if (listed === null || list.held !== null || list.inTab !== null || earlier.length === 0) {
		return null;
	}
	const time = now();
	return (
		<section aria-labelledby={headingId} className={styles['root']}>
			<div className={styles['head']}>
				<h3 className={styles['heading']} id={headingId}>
					{intl.formatMessage(messages.earlierLabel)}
				</h3>
				{all !== null && (earlier.length > SHOWN || listed.more) ? (
					<Button
						ref={setAllButton}
						aria-expanded={allButton !== null && all.openAt === allButton}
						aria-haspopup='dialog'
						className={styles['all']}
						size='xs'
						variant='ghost'
						onClick={({ currentTarget }) => all.toggle(currentTarget)}
					>
						{intl.formatMessage(messages.earlierAll)}
					</Button>
				) : null}
			</div>
			<ul ref={setRows} className={styles['list']}>
				{earlier.slice(0, SHOWN).map((conversation) => {
					const { id, lastActive, open, title } = conversation;
					return (
						<li key={id}>
							<button
								className={styles['row']}
								data-conversation={id}
								type='button'
								onAuxClick={({ button }) => {
									if (button === 1 && list.pickInTab !== null) go(conversation, true);
								}}
								onBlur={hover.forget}
								onClick={(event) => go(conversation, withCommand(event))}
								onFocus={({ currentTarget }) => {
									if (currentTarget.matches(':focus-visible')) hover.keysOn(id);
								}}
								onKeyDown={(event) => {
									// A button takes no Enter with a key held.
									if (event.key !== 'Enter' || event.repeat || !withCommand(event)) return;
									event.preventDefault();
									event.stopPropagation();
									go(conversation, true);
								}}
								onMouseDown={(event) => {
									// The middle button starts no scrolling.
									if (event.button === 1) event.preventDefault();
								}}
							>
								<span className={styles['title']} dir='auto'>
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
					);
				})}
			</ul>
			<ConversationCard card={hover.card} conversations={conversations} holder={HOLDER} now={now} />
		</section>
	);
}
