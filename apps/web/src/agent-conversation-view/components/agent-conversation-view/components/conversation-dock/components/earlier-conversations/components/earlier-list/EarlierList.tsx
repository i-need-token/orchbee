import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	agentConversationNavigationMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import {
	formatKeyboardShortcutChord,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';
import { Button, ProductIcon } from '@orchbee/ui/components';
import {
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	type RefObject,
} from 'react';

import type { ConversationEarlierListing } from '../../../../../../types/conversation-switches';
import { typesText } from '../../../../../../utils/typesText';
import { useEarlierConversations } from '../../../../hooks/useEarlierConversations';
import { ConversationCard } from '../../../conversation-card/ConversationCard';
import { useConversationHover } from '../../../conversation-card/hooks/useConversationHover';
import {
	earlierEntry,
	groupedByDays,
	matchingEntries,
	type EarlierDays,
	type EarlierEntry,
} from '../../utils/earlier-entries';
import { EarlierRow } from '../earlier-row/EarlierRow';
import styles from './EarlierList.module.css';

/** Where the keys go as the list closes: back to what opened it, to the input box, or nowhere here. */
export type EarlierListKeys = 'back' | 'elsewhere' | 'input';

interface EarlierListProps {
	/** Whether the list stands above what opened it, so that its search field is what moves with its height. */
	readonly above: boolean;
	readonly listing: ConversationEarlierListing;
	/** Opens the Agent's page of all its conversations, where the person renames and deletes them; null for none. */
	readonly manage: (() => void) | null;
	readonly now: () => number;
	readonly platform: KeyboardShortcutPlatform;
	/** The whole list, which has the keys while the search field has not. */
	readonly root: RefObject<HTMLDivElement | null>;
	readonly search: RefObject<HTMLInputElement | null>;
	/** Whether the person works with a finger, whose tap alone puts the keys in the search field. */
	readonly touch: boolean;
	/** Closes the list. */
	readonly onDone: (keys: EarlierListKeys) => void;
}

const messages = agentConversationNavigationMessages;
const DAYS: Readonly<Record<EarlierDays, MessageDescriptor>> = {
	month: messages.earlierGroupMonth,
	older: messages.earlierGroupOlder,
	today: messages.earlierGroupToday,
	week: messages.earlierGroupWeek,
	yesterday: messages.earlierGroupYesterday,
};
/** What holds the list, which its card stands beside. */
const HOLDER = '[data-slot="popover-content"]';
/** How far a page key moves the highlight, in rows: about as many as show at once. */
const PAGE = 8;
/** How far a key moves the highlight, in rows. */
const STEPS: Readonly<Partial<Record<string, number>>> = {
	ArrowDown: 1,
	ArrowUp: -1,
	PageDown: PAGE,
	PageUp: -PAGE,
};
const NONE: readonly EarlierEntry[] = [];

/**
 * The Agent's conversations in its folder, the newest first, by the days they were last active on, to
 * search by their titles and what was said there last, and to go to one. The search field keeps the
 * keys: the arrow keys move the highlight, Enter goes to its conversation, and with the platform's
 * command key opens it in a new Tab, as a press does. One that is open elsewhere is gone to where it
 * is. Where something holds the person back, or has the conversation open in a new Tab, a line says
 * so. The last row leads to the Agent's own page of them.
 */
export function EarlierList({
	above,
	listing,
	manage,
	now,
	onDone,
	platform,
	root,
	search,
	touch,
}: EarlierListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const listId = useId();
	const reasonId = useId();
	const [rows, setRows] = useState<HTMLDivElement | null>(null);
	const { reading, retry } = useEarlierConversations(listing);
	const [query, setQuery] = useState('');
	const [chosen, setChosen] = useState<string | null>(null);
	const { current, held, inTab, pickInTab } = listing;
	const listed = reading.kind === 'listed' ? reading.list : null;
	// One time for the whole list, which is open for a moment.
	const time = useMemo(() => (listed === null ? 0 : now()), [listed, now]);
	const entries = useMemo(() => listed?.conversations.map(earlierEntry) ?? NONE, [listed]);
	const groups = useMemo(
		() => groupedByDays(matchingEntries(entries, query), time),
		[entries, query, time],
	);
	const shown = useMemo(() => groups.flatMap((group) => group.entries), [groups]);
	const isCurrent = ({ conversation }: EarlierEntry): boolean => conversation.id === current;
	const first = touch ? undefined : (shown.find((entry) => !isCurrent(entry)) ?? shown[0]);
	const highlight = shown.find(({ conversation }) => conversation.id === chosen) ?? first ?? null;
	const hover = useConversationHover({ holder: HOLDER, onPoint: setChosen, rows });

	const go = useMemoizedFn((entry: EarlierEntry, asked: 'here' | 'in-tab') => {
		const { conversation } = entry;
		if (isCurrent(entry)) {
			onDone('back');
			return;
		}
		// Where it shows already takes the keys: two runs of the Agent in one conversation would each
		// write over what the other did.
		if (conversation.open?.show?.() === true) {
			onDone('elsewhere');
			return;
		}
		if (held !== null) return;
		if (asked === 'in-tab' && pickInTab !== null) {
			onDone('back');
			pickInTab(conversation);
			return;
		}
		onDone(inTab === null ? 'input' : 'back');
		listing.pick(conversation);
	});
	/** Whether the platform's command key goes with what the person pressed. */
	const withCommand = ({ ctrlKey, metaKey }: KeyboardEvent | MouseEvent): boolean =>
		platform === 'apple' ? metaKey : ctrlKey;
	const press = useMemoizedFn((entry: EarlierEntry, event: MouseEvent) =>
		go(entry, withCommand(event) ? 'in-tab' : 'here'),
	);
	const openInTab = useMemoizedFn((entry: EarlierEntry) => {
		if (pickInTab !== null) go(entry, 'in-tab');
	});
	const move = (by: number): void => {
		if (shown.length === 0) return;
		const at = highlight === null ? -1 : shown.indexOf(highlight);
		const last = shown.length - 1;
		let to = at + by;
		if (at < 0) to = by > 0 ? 0 : last;
		else if (Math.abs(by) > 1) to = Math.min(Math.max(to, 0), last);
		else to = (to + shown.length) % shown.length;
		const id = shown[to]?.conversation.id;
		if (id === undefined) return;
		setChosen(id);
		hover.keysOn(id);
	};
	const keyDown = useMemoizedFn((event: KeyboardEvent<HTMLDivElement>) => {
		// The keys are the list's while it is open: the conversation it came from has shortcuts of its own.
		event.stopPropagation();
		const { altKey, currentTarget, ctrlKey, key, metaKey, nativeEvent, repeat, shiftKey, target } =
			event;
		if (nativeEvent.isComposing) return;
		if (key === 'Escape') {
			event.preventDefault();
			onDone('back');
			return;
		}
		if (key === 'Tab') {
			// Nothing but the list is reached from it.
			event.preventDefault();
			const stops = [
				...currentTarget.querySelectorAll<HTMLElement>('input, button:not([tabindex="-1"])'),
			];
			const at = stops.findIndex((stop) => stop === target);
			stops.at((shiftKey ? Math.max(at, 0) - 1 : at + 1) % stops.length)?.focus();
			return;
		}
		const button = target instanceof Element && target.closest('button') !== null;
		if (key === 'Enter') {
			if (button) return;
			event.preventDefault();
			// A key still down from what opened the list picks nothing.
			if (!repeat && highlight !== null) go(highlight, withCommand(event) ? 'in-tab' : 'here');
			return;
		}
		const by = STEPS[key];
		if (by !== undefined && !(altKey || ctrlKey || metaKey || shiftKey)) {
			event.preventDefault();
			move(by);
			return;
		}
		// The browser types the key into the field once this is over.
		if (target !== search.current && typesText(nativeEvent, platform)) search.current?.focus();
	});
	const tryAgain = (): void => {
		// The button goes as it is pressed.
		(touch ? root : search).current?.focus();
		retry();
	};

	const tallest = useRef(0);
	useLayoutEffect(() => {
		const element = root.current;
		if (!above || element === null || element.offsetHeight <= tallest.current) return;
		// Fewer rows leave it as tall as it was, so that the search field stays where the person types.
		tallest.current = element.offsetHeight;
		element.style.minBlockSize = `min(${tallest.current}px, var(--available-height))`;
	});

	const label = intl.formatMessage(messages.earlierLabel);
	const searchLabel = intl.formatMessage(messages.earlierSearch);
	const optionId = (entry: EarlierEntry): string => `${listId}-${entry.conversation.id}`;
	const inTabKeys =
		pickInTab === null
			? null
			: formatKeyboardShortcutChord({ code: 'Enter', modifiers: ['mod'] }, platform);
	const reason = inTab ?? held;
	const searches = query.trim() !== '';
	let status: ReactNode = null;
	if (reading.kind === 'loading') {
		status = (
			<span className={styles['coming']}>{intl.formatMessage(messages.earlierLoading)}</span>
		);
	} else if (reading.kind === 'failed') {
		status = (
			<>
				{intl.formatMessage(messages.earlierFailed)}
				<Button size={touch ? 'default' : 'xs'} variant='secondary' onClick={tryAgain}>
					{intl.formatMessage(agentConversationComposerMessages.tryAgain)}
				</Button>
			</>
		);
	} else if (searches && shown.length === 0) {
		status = intl.formatMessage(messages.earlierNoMatch);
	} else if (!searches && shown.every(isCurrent) && listed?.more !== true) {
		// Where older ones were left out, the line that says so stands for an empty list.
		status = intl.formatMessage(messages.earlierNone);
	}
	return (
		<>
			<div
				ref={root}
				className={styles['root']}
				data-touch={touch ? '' : undefined}
				tabIndex={-1}
				onKeyDown={keyDown}
				onMouseDown={(event) => {
					// The keys stay in the search field, and the middle button starts no scrolling.
					if (event.target !== search.current) event.preventDefault();
				}}
			>
				<input
					ref={search}
					aria-activedescendant={highlight === null ? undefined : optionId(highlight)}
					aria-autocomplete='list'
					aria-controls={listId}
					aria-describedby={reason === null ? undefined : reasonId}
					aria-expanded
					aria-label={searchLabel}
					autoComplete='off'
					className={styles['search']}
					placeholder={searchLabel}
					role='combobox'
					spellCheck={false}
					value={query}
					onChange={({ currentTarget }) => {
						setQuery(currentTarget.value);
						setChosen(null);
						hover.forget();
						if (rows !== null) rows.scrollTop = 0;
					}}
				/>
				{reason === null ? null : (
					<p className={styles['reason']} id={reasonId}>
						{reason}
					</p>
				)}
				<div ref={setRows} className={styles['rows']}>
					<div aria-label={label} className={styles['list']} id={listId} role='listbox'>
						{groups.map((group) => (
							<div
								key={group.days}
								aria-labelledby={`${listId}-${group.days}`}
								className={styles['group']}
								role='group'
							>
								<div className={styles['days']} id={`${listId}-${group.days}`} role='presentation'>
									{intl.formatMessage(DAYS[group.days])}
								</div>
								{group.entries.map((entry) => {
									const { id, open } = entry.conversation;
									// One that shows in Orchbee is gone to, whichever way the person presses it.
									const shows = id === current || (open?.show ?? null) !== null;
									return (
										<EarlierRow
											key={id}
											current={id === current}
											entry={entry}
											held={held !== null && !shows}
											highlighted={highlight === entry}
											id={optionId(entry)}
											inTabKeys={shows ? null : inTabKeys}
											now={time}
											touch={touch}
											onOpenInTab={openInTab}
											onPress={press}
										/>
									);
								})}
							</div>
						))}
					</div>
					{status === null ? null : (
						<p className={styles['status']} role='status'>
							{status}
						</p>
					)}
					{listed?.more === true ? (
						<p className={styles['status']}>{intl.formatMessage(messages.earlierOlder)}</p>
					) : null}
				</div>
				{manage === null ? null : (
					<div className={styles['foot']}>
						<Button
							aria-disabled={reason === null ? undefined : true}
							className={styles['manage']}
							size={touch ? 'default' : 'sm'}
							variant='ghost'
							onClick={
								reason === null
									? () => {
											onDone('input');
											manage();
										}
									: undefined
							}
						>
							<ProductIcon name='settings' />
							{intl.formatMessage(messages.earlierManage)}
						</Button>
					</div>
				)}
			</div>
			<ConversationCard
				card={hover.card}
				conversations={listed?.conversations ?? []}
				holder={HOLDER}
				now={now}
			/>
		</>
	);
}
