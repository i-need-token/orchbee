import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
	type KeyboardEvent,
	type RefObject,
} from 'react';

import type { AgentConversation, ConversationItem } from '../../../../agent-conversation-model';
import type { ConversationPlace, ConversationRow } from '../../../../agent-conversation-policy';
import type { ConversationDisclosure } from '../../../ConversationDisclosure';
import { clearFindMatches, paintFindMatches } from '../../../conversation-find-paint';
import type {
	ConversationHit,
	ConversationSearch,
	ConversationSearchState,
} from '../../../ConversationSearch';
import type { ConversationRowsView, ConversationViewport } from '../../../ConversationViewport';
import { findOpens } from '../utils/findOpens';

interface ConversationFindOptions {
	readonly conversation: AgentConversation;
	readonly disclosure: ConversationDisclosure;
	/** The disclosure's key, and scope, for whether the conversation's thinking shows. */
	readonly thinking: string;
	readonly list: RefObject<HTMLElement | null>;
	readonly placeOfItem: (itemId: string, offset: number) => ConversationPlace | null;
	readonly rows: readonly ConversationRow[];
	readonly search: ConversationSearch;
	readonly view: ConversationRowsView;
	readonly viewport: ConversationViewport;
	/** Keeps the way back to where the list shows, before find moves it to a match. */
	readonly keepBack: () => void;
}

/** The match find is at: the hit, the row that shows it, and which of the item's hits it is. */
interface FindCurrent {
	readonly hit: ConversationHit;
	readonly key: string;
	readonly ordinal: number;
	/** Each time find goes to a match, even the same again. */
	readonly serial: number;
}

/** A conversation's find, and what its box shows. */
export interface ConversationFindView {
	readonly open: boolean;
	readonly query: string;
	readonly outputs: boolean;
	readonly state: ConversationSearchState;
	/** Which of the hits find is at, from 0; null before it goes to one. */
	readonly position: number | null;
	readonly input: RefObject<HTMLInputElement | null>;
	/** The box, which floats over the list's top: find shows a match below it. */
	readonly bar: RefObject<HTMLElement | null>;
	/** Opens the box, which takes the keys with its text selected. */
	readonly show: () => void;
	/** Closes the box, which leaves the list at the match it was at, open as it was shown. */
	readonly close: () => void;
	/** Takes Esc while the box is open. */
	readonly onKeyDown: (event: KeyboardEvent) => void;
	/** Takes the text as the person leaves it, and finds it unless an input method still composes. */
	readonly setQuery: (query: string, composing: boolean) => void;
	readonly setOutputs: (outputs: boolean) => void;
	readonly step: (direction: 'next' | 'previous') => void;
}

/** How long find leaves the person to type on, as VS Code's. */
const TYPING_MS = 200;
/** How long find leaves a conversation under way to grow before it counts the matches again. */
const RECOUNT_MS = 1000;
/** Where find puts a match it brings into sight, as a share of the list's height from its top. */
const MATCH_LINE = 1 / 3;
/** How near the list's edges a match may show before find brings it further into sight. */
const EDGE = 48;
/** How far below find's box a match shows at least. */
const CLEARANCE = 16;

function sameHit(one: ConversationHit, other: ConversationHit): boolean {
	return (
		one.itemId === other.itemId &&
		one.field === other.field &&
		one.offset === other.offset &&
		one.turnId === other.turnId
	);
}

/** The item a hit is in. */
function itemOf(conversation: AgentConversation, hit: ConversationHit): ConversationItem | null {
	for (const entry of conversation.entries) {
		if (entry.kind !== 'turn' || entry.id !== hit.turnId) continue;
		if (entry.prompt?.id === hit.itemId) return entry.prompt;
		return entry.items.find((item) => item.id === hit.itemId) ?? null;
	}
	return null;
}

/** The index among a conversation's turns of the turn with this id; 0 where none has it. */
function turnIndex(conversation: AgentConversation, turnId: string | null): number {
	let index = 0;
	for (const entry of conversation.entries) {
		if (entry.kind !== 'turn') continue;
		if (entry.id === turnId) return index;
		index += 1;
	}
	return 0;
}

/**
 * Find in a conversation, as VS Code's find widget: the text is found in the conversation's data as
 * the person types, from the turn in sight on; the first match from there comes into sight, and the
 * keys step through the rest around the ends. What holds a match opens while find shows it and
 * folds back once find moves on, except the last, which stays open once find closes on it.
 */
export function useConversationFind({
	conversation,
	disclosure,
	keepBack,
	list,
	placeOfItem,
	rows,
	search,
	thinking,
	view,
	viewport,
}: ConversationFindOptions): ConversationFindView {
	const [open, setOpen] = useState(false);
	const [query, setQueryState] = useState('');
	const [outputs, setOutputsState] = useState(false);
	const [current, setCurrent] = useState<FindCurrent | null>(null);
	const state = useSyncExternalStore(search.subscribe, search.state);
	const input = useRef<HTMLInputElement>(null);
	const bar = useRef<HTMLElement>(null);
	const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	/** The turn find started from, which each new text is found from first. */
	const origin = useRef(0);
	/** Whether the search under way goes to its first match once it finds it. */
	const goesToFirst = useRef(false);
	/** The match whose row find last brought further into sight. */
	const placed = useRef<number | null>(null);
	const takeKeys = useMemoizedFn(() => {
		input.current?.focus({ preventScroll: true });
		input.current?.select();
	});
	useLayoutEffect(() => {
		if (open) takeKeys();
	}, [open, takeKeys]);
	// The list makes room above its first row while the box shows, so that a match there can show
	// below the box too, as VS Code's editor does under its find widget.
	useLayoutEffect(() => viewport.repad(), [open, viewport]);
	/** How far below the list's top edge a match shows clear of the box. */
	const clearLine = useMemoizedFn((): number => {
		const shown = list.current?.getBoundingClientRect();
		const box = bar.current?.getBoundingClientRect();
		if (shown === undefined || box === undefined) return EDGE;
		return Math.max(EDGE, box.bottom - shown.top + CLEARANCE);
	});
	const goTo = useMemoizedFn((hits: readonly ConversationHit[], index: number) => {
		const hit = hits[index];
		if (hit === undefined) return;
		const place = placeOfItem(hit.itemId, hit.offset);
		if (place === null) return;
		const opens = findOpens(place, hit, itemOf(conversation, hit), thinking);
		disclosure.showForFind(opens.rows, opens.parts);
		let ordinal = 0;
		for (let at = 0; at < index; at += 1) if (hits[at]?.itemId === hit.itemId) ordinal += 1;
		setCurrent({ hit, key: place.key, ordinal, serial: (current?.serial ?? 0) + 1 });
		keepBack();
		viewport.reveal(place.key, clearLine());
	});
	// A new text, once found, goes to its first match from where find started.
	useEffect(
		() =>
			search.subscribe(() => {
				const found = search.state();
				if (!goesToFirst.current || found.hits.length === 0) return;
				if (found.ahead < found.hits.length) goTo(found.hits, found.ahead);
				else if (found.done) goTo(found.hits, 0);
				else return;
				goesToFirst.current = false;
			}),
		[goTo, search],
	);
	/** The conversation as find last searched it. */
	const searched = useRef<AgentConversation | null>(null);
	const find = useMemoizedFn((text: string, all: boolean) => {
		goesToFirst.current = text !== '';
		searched.current = conversation;
		search.search(conversation, text, all, { from: origin.current, quiet: false });
		if (text === '') {
			disclosure.showForFind(new Map(), new Map());
			clearFindMatches();
			setCurrent(null);
		}
	});
	// A conversation under way is found in again once it grew a while, keeping the match find is at.
	const recount = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const findAgain = useMemoizedFn(() => {
		recount.current = undefined;
		if (!open || state.query === '' || searched.current === conversation) return;
		searched.current = conversation;
		search.search(conversation, state.query, state.outputs, { from: origin.current, quiet: true });
	});
	useEffect(() => {
		if (!open || recount.current !== undefined) return;
		recount.current = setTimeout(findAgain, RECOUNT_MS);
	}, [conversation, findAgain, open]);
	useEffect(
		() => () => {
			clearTimeout(typing.current);
			clearTimeout(recount.current);
			search.clear();
			clearFindMatches();
		},
		[search],
	);
	// The match find is at is painted once its row is drawn, and brought further into sight where
	// the row is taller than the list shows of it or the box covers it.
	useLayoutEffect(() => {
		if (!open || current === null) return;
		const row = list.current?.querySelector<HTMLElement>(
			`[data-row-key="${CSS.escape(current.key)}"]`,
		);
		if (row === null || row === undefined) return;
		const range = paintFindMatches(row, state.query, current.ordinal);
		const shown = list.current?.getBoundingClientRect();
		if (range === null || shown === undefined || placed.current === current.serial) return;
		placed.current = current.serial;
		const { bottom, top } = range.getBoundingClientRect();
		const clear = clearLine();
		if (top >= shown.top + clear && bottom <= shown.bottom - EDGE) return;
		const rowTop = row.getBoundingClientRect().top;
		const line = Math.max(shown.height * MATCH_LINE, clear);
		viewport.reveal(current.key, line - (top - rowTop));
	}, [clearLine, current, list, open, state.query, view, viewport]);
	const show = useMemoizedFn(() => {
		if (open) {
			takeKeys();
			return;
		}
		const at = viewport.atRevealLine();
		origin.current = turnIndex(conversation, rows[at]?.turn ?? null);
		setOpen(true);
		if (query !== '') find(query, outputs);
	});
	const close = useMemoizedFn(() => {
		clearTimeout(typing.current);
		goesToFirst.current = false;
		search.clear();
		clearFindMatches();
		disclosure.showForFind(new Map(), new Map(), true);
		setCurrent(null);
		setOpen(false);
		list.current?.focus({ preventScroll: true });
	});
	const onKeyDown = useMemoizedFn((event: KeyboardEvent) => {
		const modified = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
		if (!open || event.key !== 'Escape' || modified || event.nativeEvent.isComposing) return;
		event.preventDefault();
		event.stopPropagation();
		close();
	});
	const setQuery = useMemoizedFn((next: string, composing: boolean) => {
		setQueryState(next);
		clearTimeout(typing.current);
		if (composing) return;
		typing.current = setTimeout(() => find(next, outputs), TYPING_MS);
	});
	const setOutputs = useMemoizedFn((next: boolean) => {
		setOutputsState(next);
		clearTimeout(typing.current);
		if (query !== '') find(query, next);
	});
	const position = current === null ? -1 : state.hits.findIndex((hit) => sameHit(hit, current.hit));
	const step = useMemoizedFn((direction: 'next' | 'previous') => {
		const { hits } = state;
		if (hits.length === 0) return;
		goesToFirst.current = false;
		let index: number;
		if (position >= 0) index = position + (direction === 'next' ? 1 : -1);
		else index = direction === 'next' ? state.ahead : state.ahead - 1;
		goTo(hits, (index + hits.length) % hits.length);
		input.current?.focus({ preventScroll: true });
	});
	return {
		bar,
		close,
		input,
		onKeyDown,
		open,
		outputs,
		position: position < 0 ? null : position,
		query,
		setOutputs,
		setQuery,
		show,
		state,
		step,
	};
}
