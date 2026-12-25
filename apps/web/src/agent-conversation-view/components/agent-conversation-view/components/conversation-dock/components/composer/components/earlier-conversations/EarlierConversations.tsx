import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	agentConversationNavigationMessages,
	useOrchbeeIntl,
	type IntlShape,
} from '@orchbee/i18n';
import {
	Button,
	Input,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';

import type { ConversationEarlier } from '../../../../../../../../agent-conversation-view-ports';
import type { ConversationEarlierPicker } from '../../../../../../types/conversation-switches';
import { useEarlierConversations } from '../../hooks/useEarlierConversations';
import styles from './EarlierConversations.module.css';

interface EarlierConversationsProps {
	/** Opens the Agent's page of all its conversations, where the person deletes them; null for none. */
	readonly manage: (() => void) | null;
	readonly picker: ConversationEarlierPicker;
	readonly now: () => number;
	/** Whether the person works with a finger, whose tap alone puts the keys in the search field. */
	readonly touch: boolean;
	/** Hands the keys back to the input box once the list closes. */
	readonly onClosed: () => void;
}

const messages = agentConversationNavigationMessages;

/** The units an age is told in, the longest first, with the seconds each holds. */
const UNITS = [
	['year', 365 * 86_400],
	['month', 30 * 86_400],
	['week', 7 * 86_400],
	['day', 86_400],
	['hour', 3600],
	['minute', 60],
] as const;

/** How long ago a conversation was last active, in its longest whole unit: `3 days ago`. */
function age(intl: IntlShape, time: number, now: number): string {
	const seconds = Math.round((time - now) / 1000);
	for (const [unit, length] of UNITS) {
		const whole = Math.trunc(seconds / length);
		if (whole !== 0) return intl.formatRelativeTime(whole, unit);
	}
	return intl.formatRelativeTime(0, 'second', { numeric: 'auto' });
}

/** The conversations whose titles hold what the person searched for, the newest first. */
function matching(
	conversations: readonly ConversationEarlier[],
	current: string,
	query: string,
): readonly ConversationEarlier[] {
	const needle = query.trim().toLocaleLowerCase();
	return conversations.filter(
		({ id, title }) =>
			id !== current && (needle === '' || (title?.toLocaleLowerCase().includes(needle) ?? false)),
	);
}

/**
 * The Agent's earlier conversations in its folder, above the input box, the newest first, each by its
 * title and how long ago it was active, to search by title and go to one. The search field takes the
 * keys: the arrow keys move the highlight, Enter goes to it, Escape closes the list. One that is open
 * already says so, and goes to where it shows. The last row leads to the Agent's own page of them,
 * where the person deletes one. While the Agent does something that going would cut short, the list
 * says so and goes only to those that show elsewhere.
 */
export function EarlierConversations({
	manage,
	now,
	onClosed,
	picker,
	touch,
}: EarlierConversationsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const listId = useId();
	const { reading, retry } = useEarlierConversations(picker.load);
	const [query, setQuery] = useState('');
	const [chosen, setChosen] = useState<string | null>(null);
	const listed = reading.kind === 'listed' ? reading.list : null;
	const { current } = picker;
	const shown = useMemo(
		() => (listed === null ? [] : matching(listed.conversations, current, query)),
		[current, listed, query],
	);
	const highlight = shown.find(({ id }) => id === chosen) ?? shown[0] ?? null;
	const held = picker.held;
	const close = useMemoizedFn(() => {
		picker.close();
		onClosed();
	});
	const pick = useMemoizedFn(({ id, open }: ConversationEarlier) => {
		// The place it shows in takes the keys.
		if (open?.show?.() === true) {
			picker.close();
			return;
		}
		if (held !== null) return;
		picker.pick(id);
		onClosed();
	});
	const keyDown = useMemoizedFn((event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === 'Escape') {
			event.preventDefault();
			close();
			return;
		}
		if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
			event.preventDefault();
			if (highlight !== null) pick(highlight);
			return;
		}
		let step = 0;
		if (event.key === 'ArrowDown') step = 1;
		else if (event.key === 'ArrowUp') step = -1;
		if (step === 0 || shown.length === 0) return;
		event.preventDefault();
		const index = highlight === null ? -1 : shown.indexOf(highlight);
		setChosen(shown[(index + step + shown.length) % shown.length]?.id ?? null);
	});
	const time = now();
	const optionId = (conversationId: string): string => `${listId}-${conversationId}`;
	const label = intl.formatMessage(messages.earlierLabel);
	const search = intl.formatMessage(messages.earlierSearch);
	const closeLabel = intl.formatMessage(messages.earlierClose);
	let status: ReactNode = null;
	if (reading.kind === 'loading') {
		status = intl.formatMessage(messages.earlierLoading);
	} else if (reading.kind === 'failed') {
		status = (
			<>
				{intl.formatMessage(messages.earlierFailed)}
				<Button size='xs' variant='ghost' onClick={retry}>
					{intl.formatMessage(agentConversationComposerMessages.tryAgain)}
				</Button>
			</>
		);
	} else if (shown.length === 0 && (query.trim() !== '' || listed?.more !== true)) {
		// Where older ones were left out, the line that says so stands for an empty list.
		status = intl.formatMessage(
			query.trim() === '' ? messages.earlierNone : messages.earlierNoMatch,
		);
	}
	return (
		<section aria-label={label} className={styles['root']} data-card=''>
			<div className={styles['search']}>
				<span className={styles['icon']}>
					<ProductIcon name='search' />
				</span>
				<Input
					aria-activedescendant={highlight === null ? undefined : optionId(highlight.id)}
					aria-autocomplete='list'
					aria-controls={listId}
					aria-expanded
					aria-label={search}
					autoFocus={!touch}
					className={styles['input']}
					placeholder={search}
					role='combobox'
					spellCheck={false}
					value={query}
					onChange={({ currentTarget }) => {
						setQuery(currentTarget.value);
						setChosen(null);
					}}
					onKeyDown={keyDown}
				/>
				<Tooltip>
					<TooltipTrigger
						render={
							<Button aria-label={closeLabel} size='icon-xs' variant='ghost' onClick={close} />
						}
					>
						<ProductIcon name='close' />
					</TooltipTrigger>
					<TooltipContent>{closeLabel}</TooltipContent>
				</Tooltip>
			</div>
			{held === null ? null : <p className={styles['held']}>{held}</p>}
			<ul aria-label={label} className={styles['list']} id={listId} role='listbox'>
				{shown.map((conversation) => {
					const { id, lastActive, open, title } = conversation;
					const shows = (open?.show ?? null) !== null;
					return (
						<li
							key={id}
							aria-disabled={held === null || shows ? undefined : true}
							aria-selected={highlight?.id === id}
							className={styles['option']}
							id={optionId(id)}
							role='option'
							onClick={() => pick(conversation)}
							onPointerDown={(event) => event.preventDefault()}
							onPointerMove={() => setChosen(id)}
						>
							<span className={styles['title']} data-untitled={title === null ? '' : undefined}>
								{title ?? intl.formatMessage(messages.earlierUntitled)}
							</span>
							{open === null ? null : (
								<span className={styles['open']}>
									{intl.formatMessage(shows ? messages.earlierOpen : messages.earlierOpenOutside)}
								</span>
							)}
							<span className={styles['time']}>{age(intl, lastActive, time)}</span>
						</li>
					);
				})}
			</ul>
			{status === null ? null : (
				<p className={styles['status']} role='status'>
					{status}
				</p>
			)}
			{listed?.more === true ? (
				<p className={styles['status']}>{intl.formatMessage(messages.earlierOlder)}</p>
			) : null}
			{manage === null ? null : (
				<div className={styles['foot']}>
					<Button
						aria-disabled={held === null ? undefined : true}
						className={styles['manage']}
						size='sm'
						variant='ghost'
						onClick={
							held === null
								? () => {
										close();
										manage();
									}
								: undefined
						}
					>
						{intl.formatMessage(messages.earlierManage)}
					</Button>
				</div>
			)}
		</section>
	);
}
