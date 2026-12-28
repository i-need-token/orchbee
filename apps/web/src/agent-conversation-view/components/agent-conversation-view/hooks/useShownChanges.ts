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
import type {
	AskedChanges,
	ChangesCardFit,
	ChangesPanePlace,
	ShownChanges,
} from '../../../ShownChanges';
import { fitChangesCard } from '../utils/fitChangesCard';
import { giveListKeys } from '../utils/giveListKeys';
import { TEXT_FIELD } from '../utils/text-field';

/** How wide a view shows the pane beside its conversation, in pixels; a narrower one over its list. */
const BESIDE = 1024;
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

/** What a view shows of a turn's changes, in a card or in the pane, and how that opens and closes. */
interface ShownChangesHandle {
	/** What the pane shows, and from where on; null while it does not show. */
	readonly pane: { readonly asked: AskedChanges; readonly told: TurnChanges } | null;
	/** Whether the pane stands beside the conversation; else it lies over its list. */
	readonly beside: boolean;
	/** The part of the pane that scrolls. */
	readonly room: RefObject<HTMLDivElement | null>;
	/** Puts away what shows: the pane, back to the card it was opened from, or the card. */
	readonly close: () => void;
	/** Closes what shows for a key that means so, which it then takes. */
	readonly closeByKey: (event: KeyboardEvent<HTMLElement>) => void;
	/** Puts the card away for a click elsewhere in the list. */
	readonly closeByClick: (event: MouseEvent<HTMLElement>) => void;
	/** Shows in the pane what the card does, and all else its turn changed. */
	readonly enlarge: () => void;
	/** Goes to the file before or after the one in sight, while the keys are at it; whether they are. */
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
): Pick<ChangesPanePlace, 'change' | 'path'> | null {
	for (const file of files) {
		const change = file.changes.findIndex((one) => changes.includes(one));
		if (change >= 0) return { change, path: file.path };
	}
	return null;
}

/**
 * Shows what a turn changed: at first in a card over the conversation, which stays where it is, and
 * on request in the pane, beside the conversation or over its list as the view has room. A view with
 * no room for a card shows the pane at once, and so does one whose pane shows already. While a card
 * shows, its row keeps its place as the conversation goes on, which the list follows again after that.
 *
 * The keys go to what shows where the person pressed a key for it, and back to the line that opened
 * it once it closes; what they type stays in the input box.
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
	const asked = useSyncExternalStore(changes.subscribe, changes.asked);
	const card = useSyncExternalStore(changes.subscribe, changes.card);
	const [beside, setBeside] = useState(false);
	useLayoutEffect(() => {
		const element = frame.current;
		if (element === null) return undefined;
		const measure = (): void => setBeside(element.clientWidth >= BESIDE);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [frame]);
	const turn = asked?.turn ?? null;
	const told = useMemo(() => changesOf(conversation, turn), [conversation, turn]);
	// A turn that went, as the conversation went back to before it, takes its changes with it; one not
	// read yet, as while the record is still being read, has them to come.
	const [had, setHad] = useState<string | null>(null);
	if (told !== null && had !== turn) setHad(turn);
	const gone = turn !== null && told === null && had === turn;
	useEffect(() => {
		if (gone) changes.closePane();
	}, [changes, gone]);
	// The card goes with its row in the same way, as with a step once its process is folded.
	const cardRow = card?.row ?? null;
	const stands = useMemo(
		() => cardRow !== null && rows.some(({ key }) => key === cardRow),
		[cardRow, rows],
	);
	const [stood, setStood] = useState<string | null>(null);
	if (stands && stood !== cardRow) setStood(cardRow);
	const cardGone = cardRow !== null && !stands && stood === cardRow;
	useEffect(() => {
		if (cardGone) changes.closeCard();
	}, [cardGone, changes]);
	useLayoutEffect(() => {
		if (cardRow === null) viewport.unpin(false);
		else viewport.pin(cardRow);
	}, [cardRow, viewport]);

	const room = useRef<HTMLDivElement>(null);
	/** What the changes were opened from, which takes the keys back. */
	const opener = useRef<HTMLElement | null>(null);
	const takesKeys = useRef(false);
	const cardElement = (): HTMLElement | null =>
		list.current?.querySelector<HTMLElement>(CARD) ?? null;
	const shownElement = (): HTMLElement | null =>
		asked === null ? cardElement() : (room.current?.parentElement ?? null);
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
		if (card === null || asked !== null) return;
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
		const takes = asked === null ? list.current?.querySelector<HTMLElement>(READER) : room.current;
		if (takes === null || takes === undefined) return;
		takesKeys.current = false;
		giveListKeys(takes);
	});
	/** Notes what had the keys, for them to go on to what is to show and to come back afterwards. */
	const leaveKeys = (toPane: boolean): void => {
		const { activeElement } = document;
		if (!(activeElement instanceof HTMLElement)) return;
		if (frame.current?.contains(activeElement) !== true || activeElement.matches(TEXT_FIELD))
			return;
		const covers = toPane && !beside;
		takesKeys.current = covers || activeElement.matches(':focus-visible');
		const inShown = shownElement()?.contains(activeElement) === true;
		if (inShown) takesKeys.current = true;
		else opener.current = activeElement;
	};
	const show = useMemoizedFn((row: ChangesRow | StepRow, path: string | null): boolean => {
		const held = changesOf(conversation, row.turn);
		if (row.turn === null || held === null) return false;
		const first = held.files[0]?.path ?? null;
		const place = row.kind === 'step' ? placeOfStep(held, row.step) : { change: null, path };
		if (place === null) return false;
		const file = row.kind === 'step' ? null : (path ?? first);
		const fit = asked === null ? fitAt(row.key, file, null) : null;
		leaveKeys(fit === null);
		if (fit === null) {
			changes.showPane({ ...place, turn: row.turn });
			return true;
		}
		changes.showCard({ fit, path: file, row: row.key, turn: row.turn });
		return true;
	});
	const enlarge = useMemoizedFn(() => {
		if (card === null) return;
		const held = changesOf(conversation, card.turn);
		const row = rows.find(({ key }) => key === card.row);
		if (held === null) return;
		const place =
			row?.kind === 'step' ? placeOfStep(held, row.step) : { change: null, path: card.path };
		if (place === null) return;
		leaveKeys(true);
		changes.showPane({ ...place, turn: card.turn });
	});
	const close = useMemoizedFn(() => {
		const { activeElement, body } = document;
		const hadKeys = activeElement === body || shownElement()?.contains(activeElement) === true;
		if (asked !== null) {
			// What the pane was opened from is in sight again once it closed, the card with it.
			takesKeys.current = hadKeys && card !== null;
			flushSync(() => changes.closePane());
			if (card !== null) return;
		} else {
			flushSync(() => {
				changes.closeCard();
				viewport.unpin(true);
			});
		}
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
		if ((told === null && card === null) || event.nativeEvent.isComposing) return;
		// A popup's keys come here too, though it stands elsewhere in the page.
		if (!(target instanceof Node) || !currentTarget.contains(target)) return;
		event.preventDefault();
		close();
	});
	const closeByClick = useMemoizedFn(({ currentTarget, target }: MouseEvent<HTMLElement>) => {
		if (card === null || asked !== null || !(target instanceof Element)) return;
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
		if (shownElement()?.contains(document.activeElement) !== true) return false;
		const of = asked?.turn ?? card?.turn ?? null;
		const held = changesOf(conversation, of);
		// What a step changed is not one file of several to go through.
		if (of === null || held === null || (asked === null && card?.path === null)) return false;
		const at = held.files.findIndex(({ path }) => path === changes.fileOf(of));
		const file = held.files[at + (direction === 'next' ? 1 : -1)];
		if (file === undefined) return true;
		if (asked !== null) changes.showPane({ change: null, path: file.path, turn: of });
		else if (card !== null) {
			const { fit, row } = card;
			const next = fitAt(row, file.path, fit.side) ?? fitAt(row, file.path, null) ?? fit;
			changes.showCard({ ...card, fit: next, path: file.path });
		}
		return true;
	});
	const uncover = useMemoizedFn(() => {
		changes.closeCard();
		if (!beside) changes.closePane();
	});
	return {
		beside,
		close,
		closeByClick,
		closeByKey,
		enlarge,
		pane: asked === null || told === null ? null : { asked, told },
		room,
		show,
		toFile,
		uncover,
	};
}
