import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type KeyboardEvent,
	type MouseEvent,
	type RefObject,
} from 'react';
import { flushSync } from 'react-dom';

import type { AgentConversation, ConversationToolStep } from '../../../../agent-conversation-model';
import {
	turnChanges,
	type ChangesRow,
	type ConversationRow,
	type StepRow,
	type TurnChanges,
} from '../../../../agent-conversation-policy';
import type { ConversationViewport } from '../../../ConversationViewport';
import type { AskedChanges, ChangesCardFit, ShownChanges } from '../../../ShownChanges';
import type { ShownChangesWindow } from '../components/changes-window/ChangesWindow';
import { fitChangesCard } from '../utils/fitChangesCard';
import { giveListKeys } from '../utils/giveListKeys';
import { TEXT_FIELD } from '../utils/text-field';

const CARD = '[data-changes-card]';
/** The part of a card that scrolls. */
const READER = '[data-changes-reader]';

interface ShownChangesOptions {
	readonly changes: ShownChanges;
	/** The conversation as the list shows it. */
	readonly conversation: AgentConversation;
	readonly focusList: () => void;
	/** The view's root. */
	readonly frame: RefObject<HTMLElement | null>;
	/** What the rows scroll in. */
	readonly list: RefObject<HTMLElement | null>;
	readonly rows: readonly ConversationRow[];
	readonly viewport: ConversationViewport;
}

/** What a view shows of a turn's changes, in a card or in the window, and how that opens and closes. */
interface ShownChangesHandle {
	/** What the window shows; null while it does not. */
	readonly window: ShownChangesWindow | null;
	/** Puts the card away, and gives back the keys it had. */
	readonly close: () => void;
	/** Closes the card for a key that means so, which it then takes. */
	readonly closeByKey: (event: KeyboardEvent<HTMLElement>) => void;
	/** Puts the card away for a click elsewhere in the list. */
	readonly closeByClick: (event: MouseEvent<HTMLElement>) => void;
	/** Puts the window away, which asks `keysBack` what takes its keys. */
	readonly closeWindow: () => void;
	/** Shows in the window what the card does, and all else its turn changed. */
	readonly enlarge: () => void;
	readonly keysBack: () => HTMLElement | null;
	/** Goes to the file before or after the card's, while the keys are at it; whether they are. */
	readonly toFile: (direction: 'next' | 'previous') => boolean;
	/**
	 * Shows what a row tells of: a file of a turn's list by its path, or its first, or what a step
	 * changed. Answers whether the turn's changes hold it, as they hold none that failed.
	 */
	readonly show: (row: ChangesRow | StepRow, path: string | null) => boolean;
	/** Has the list in sight, for what is to show in it. */
	readonly uncover: () => void;
}

/** What a turn of a conversation changed; null for a turn it does not hold, or one that changed nothing. */
function changesOf(conversation: AgentConversation, turn: string | null): TurnChanges | null {
	if (turn === null) return null;
	const entry = conversation.entries.find(({ id }) => id === turn);
	if (entry?.kind !== 'turn') return null;
	const told = turnChanges(entry, conversation.workspace);
	return told.files.length === 0 ? null : told;
}

/** Where a turn's changes hold the first of what a step changed; null where they hold none of it. */
function placeOfStep(
	{ files }: TurnChanges,
	{ changes }: ConversationToolStep,
): AskedChanges | null {
	for (const file of files) {
		const change = file.changes.findIndex((one) => changes.includes(one));
		if (change >= 0) return { change, path: file.path };
	}
	return null;
}

/**
 * Shows what a turn changed: at first in a card over the conversation, which stays where it is, and
 * on request large, in a window over the page. A view with no room for a card opens the window at
 * once. While either shows, the row it was opened from keeps its place as the conversation goes on,
 * which the list follows again after that.
 *
 * The keys go to a card where the person pressed a key for it, and back to the line that opened it
 * once it closes; what they type stays in the input box. The window takes them, and gives them back to
 * what had them.
 */
export function useShownChanges({
	changes,
	conversation,
	focusList,
	frame,
	list,
	rows,
	viewport,
}: ShownChangesOptions): ShownChangesHandle {
	const place = useSyncExternalStore(changes.subscribe, changes.window);
	const card = useSyncExternalStore(changes.subscribe, changes.card);
	const turn = place?.turn ?? null;
	const told = useMemo(() => changesOf(conversation, turn), [conversation, turn]);
	const shown = useMemo(
		() => (place === null || told === null ? null : { place, told }),
		[place, told],
	);
	// A turn that went, as the conversation went back to before it, takes its changes with it.
	const gone = place !== null && told === null;
	useEffect(() => {
		if (gone) changes.close();
	}, [changes, gone]);
	// The card goes with its row, as with a step once its process is folded; one not read yet, as while
	// the record is still being read, is to come.
	const cardRow = card?.row ?? null;
	const stands = useMemo(
		() => cardRow !== null && rows.some(({ key }) => key === cardRow),
		[cardRow, rows],
	);
	const [stood, setStood] = useState<string | null>(null);
	if (stands && stood !== cardRow) setStood(cardRow);
	const cardGone = cardRow !== null && !stands && stood === cardRow;
	useEffect(() => {
		if (cardGone) changes.close();
	}, [cardGone, changes]);
	const pinned = cardRow ?? place?.row ?? null;
	useLayoutEffect(() => {
		if (pinned === null) viewport.unpin(false);
		else viewport.pin(pinned);
	}, [pinned, viewport]);

	/** What the card was opened from, which takes the keys back. */
	const opener = useRef<HTMLElement | null>(null);
	const takesKeys = useRef(false);
	/** What had the keys before the window. */
	const before = useRef<HTMLElement | null>(null);
	const cardElement = (): HTMLElement | null =>
		list.current?.querySelector<HTMLElement>(CARD) ?? null;
	const inCard = (): boolean => cardElement()?.contains(document.activeElement) === true;
	/** How a card fits by a line of a row as the list shows them now; null where it does not. */
	const fitAt = (
		key: string,
		path: string | null,
		kept: ChangesCardFit['side'] | null,
	): ChangesCardFit | null => {
		const row = viewport.elementOf(key)?.firstElementChild;
		const view = list.current?.getBoundingClientRect();
		if (row === null || row === undefined || view === undefined) return null;
		const name =
			path === null ? null : row.querySelector(`li [data-file-path="${CSS.escape(path)}"]`);
		const line = name?.closest('li') ?? row;
		return fitChangesCard(view, row.getBoundingClientRect(), line.getBoundingClientRect(), kept);
	};
	const refit = useMemoizedFn(() => {
		if (card === null) return;
		const { fit, path, row } = card;
		const next = fitAt(row, path, fit.side) ?? fitAt(row, path, null);
		if (next !== null) changes.fitCard(next);
	});
	useEffect(() => {
		const view = list.current;
		if (cardRow === null || view === null) return undefined;
		const observer = new ResizeObserver(refit);
		observer.observe(view);
		const row = viewport.elementOf(cardRow);
		if (row !== null) observer.observe(row);
		return () => observer.disconnect();
	}, [cardRow, list, refit, viewport]);

	useLayoutEffect(() => {
		if (!takesKeys.current) return;
		const takes = list.current?.querySelector<HTMLElement>(READER) ?? null;
		if (takes === null) return;
		takesKeys.current = false;
		giveListKeys(takes);
	});
	/** Notes what had the keys, for them to go on to a card and to come back afterwards. */
	const leaveKeys = (): void => {
		const { activeElement } = document;
		if (!(activeElement instanceof HTMLElement)) return;
		if (frame.current?.contains(activeElement) !== true || activeElement.matches(TEXT_FIELD))
			return;
		takesKeys.current = inCard() || activeElement.matches(':focus-visible');
		if (!inCard()) opener.current = activeElement;
	};
	const openWindow = (from: string, row: string, asked: AskedChanges): void => {
		const { activeElement } = document;
		// The card goes, so the keys it had go back to the line it was opened from.
		if (inCard()) before.current = opener.current;
		else before.current = activeElement instanceof HTMLElement ? activeElement : null;
		const view = frame.current?.getBoundingClientRect();
		const { clientWidth } = document.documentElement;
		const middle =
			view === undefined ? 50 : ((view.left + view.width / 2) / Math.max(1, clientWidth)) * 100;
		changes.showWindow({ ...asked, middle, row, turn: from });
	};
	const show = useMemoizedFn((row: ChangesRow | StepRow, path: string | null): boolean => {
		const held = changesOf(conversation, row.turn);
		if (row.turn === null || held === null) return false;
		const first = held.files[0]?.path ?? null;
		const asked = row.kind === 'step' ? placeOfStep(held, row.step) : { change: null, path };
		if (asked === null) return false;
		const file = row.kind === 'step' ? null : (path ?? first);
		const fit = fitAt(row.key, file, null);
		if (fit === null) {
			openWindow(row.turn, row.key, asked);
			return true;
		}
		leaveKeys();
		changes.showCard({ fit, path: file, row: row.key, turn: row.turn });
		return true;
	});
	const enlarge = useMemoizedFn(() => {
		if (card === null) return;
		const held = changesOf(conversation, card.turn);
		const row = rows.find(({ key }) => key === card.row);
		if (held === null) return;
		const asked =
			row?.kind === 'step' ? placeOfStep(held, row.step) : { change: null, path: card.path };
		if (asked !== null) openWindow(card.turn, card.row, asked);
	});
	const putAway = (): void => {
		flushSync(() => {
			changes.close();
			viewport.unpin(true);
		});
	};
	const closeWindow = useMemoizedFn(putAway);
	const keysBack = useMemoizedFn((): HTMLElement | null => {
		const back = before.current;
		before.current = null;
		return back?.isConnected === true ? back : list.current;
	});
	const close = useMemoizedFn(() => {
		const hadKeys = document.activeElement === document.body || inCard();
		putAway();
		const back = opener.current;
		opener.current = null;
		if (!hadKeys) return;
		if (back?.isConnected === true) back.focus({ focusVisible: false, preventScroll: true });
		else focusList();
	});
	const closeByKey = useMemoizedFn((event: KeyboardEvent<HTMLElement>) => {
		const { altKey, ctrlKey, currentTarget, defaultPrevented, key, metaKey, shiftKey, target } =
			event;
		if (key !== 'Escape' || altKey || ctrlKey || metaKey || shiftKey || defaultPrevented) return;
		if (card === null || event.nativeEvent.isComposing) return;
		// A popup's keys come here too, though it stands elsewhere in the page.
		if (!(target instanceof Node) || !currentTarget.contains(target)) return;
		event.preventDefault();
		close();
	});
	const closeByClick = useMemoizedFn(({ currentTarget, target }: MouseEvent<HTMLElement>) => {
		if (card === null || !(target instanceof Element)) return;
		// A popup's clicks come here too; one that ends a selection chose text, and nothing else.
		if (!currentTarget.contains(target) || document.getSelection()?.isCollapsed === false) return;
		if (target.closest(CARD) !== null) return;
		// What opened the card puts it away by itself, or has it show something else.
		const { row } = card;
		const opens = target.closest('button, [role="button"]');
		if (opens?.closest<HTMLElement>('[data-row-key]')?.dataset['rowKey'] === row) return;
		close();
	});
	const toFile = useMemoizedFn((direction: 'next' | 'previous'): boolean => {
		// What a step changed is not one file of several to go through.
		if (card === null || card.path === null || !inCard()) return false;
		const held = changesOf(conversation, card.turn);
		if (held === null) return false;
		const at = held.files.findIndex(({ path }) => path === card.path);
		const file = held.files[at + (direction === 'next' ? 1 : -1)];
		if (file === undefined) return true;
		const { fit, row } = card;
		const next = fitAt(row, file.path, fit.side) ?? fitAt(row, file.path, null) ?? fit;
		changes.showCard({ ...card, fit: next, path: file.path });
		return true;
	});
	const uncover = useMemoizedFn(() => changes.close());
	return {
		close,
		closeByClick,
		closeByKey,
		closeWindow,
		enlarge,
		keysBack,
		show,
		toFile,
		uncover,
		window: shown,
	};
}
