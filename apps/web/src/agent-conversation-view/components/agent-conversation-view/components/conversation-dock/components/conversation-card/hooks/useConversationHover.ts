import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';

import { ListHover, type ListHoverTarget } from '../../../../../../../../list-hover';
import { sideWithRoom } from '../utils/beside-list';

/** What a row of a list of conversations names its conversation in. */
const ROW = '[data-conversation]';

/** How long the pointer or the keys stay on a row before its card shows, in milliseconds. */
const SHOW_DELAY = 500;

/** The row of a conversation, whose ID is its key. */
interface ConversationHoverRow extends ListHoverTarget {
	readonly key: string;
}

interface ConversationHoverList {
	/** Selects what holds the list, beside which the card stands. */
	readonly holder: string;
	/** Hears of each conversation whose row the pointer goes to, or the wheel brings under it. */
	readonly onPoint?: ((conversationId: string) => void) | undefined;
	/** What the rows are in, and scroll in where they do; null while none show. */
	readonly rows: HTMLElement | null;
}

/** Which row of a list the pointer or the keys are on, for its card. */
export interface ConversationHover {
	readonly card: ListHover<ConversationHoverRow>;
	/** Hides the card, as the person types and other rows come under the pointer. */
	readonly forget: () => void;
	/** The keys went to the conversation's row, which comes into sight. */
	readonly keysOn: (conversationId: string) => void;
}

function rowOf(element: Element | null): ConversationHoverRow | null {
	const key = element?.getAttribute('data-conversation') ?? null;
	return element === null || key === null ? null : { element, key, kind: 'card' };
}

/** Whether `target` is in a button that is only a part of `row`, which has a tooltip of its own. */
function hasOwnHover(target: Element, row: Element): boolean {
	const button = target.closest('button');
	return button !== null && button !== row && row.contains(button);
}

/**
 * Decides when a list of conversations shows the card of one: once the pointer or the keys have stayed
 * on its row, and then at once for each next row. A press, a menu and a scroll of the person's hide it,
 * and so does a change that takes its row from the list. A row that comes under a pointer at rest, as
 * the list opens or moves there, counts for nothing until the pointer moves, and a finger presses
 * what it means.
 */
export function useConversationHover({
	holder,
	onPoint,
	rows,
}: ConversationHoverList): ConversationHover {
	const card = useMemo(
		() =>
			new ListHover<ConversationHoverRow>({
				contentOf: ({ element, key }) => (sideWithRoom(element, holder) === null ? null : key),
				delay: SHOW_DELAY,
			}),
		[holder],
	);
	/** How far the list was scrolled for the keys, which the list then tells of as any scroll. */
	const scrolledTo = useRef<number | null>(null);
	/** Whether the wheel moved the rows last, not the keys or what the person typed. */
	const wheeled = useRef(false);
	const told = useMemoizedFn((conversationId: string) => onPoint?.(conversationId));
	useEffect(() => {
		if (rows === null) return undefined;
		let last: { readonly x: number; readonly y: number } | null = null;
		const onPointer = ({ buttons, clientX: x, clientY: y, pointerType, target }: PointerEvent) => {
			// A held button selects text, or is about to.
			if (pointerType === 'touch' || buttons !== 0 || !(target instanceof Element)) return;
			const rests = last === null || (last.x === x && last.y === y);
			last = { x, y };
			const row = rowOf(target.closest(ROW));
			if (!rests) {
				card.pointerOn(row === null || hasOwnHover(target, row.element) ? null : row, x);
			}
			if (row !== null && (!rests || wheeled.current)) told(row.key);
		};
		const onLeave = ({ clientX }: PointerEvent) => card.pointerOn(null, clientX);
		const onWheel = () => {
			wheeled.current = true;
		};
		const onScroll = () => {
			if (scrolledTo.current === rows.scrollTop) return;
			scrolledTo.current = null;
			card.forget();
		};
		rows.addEventListener('pointerover', onPointer);
		rows.addEventListener('pointermove', onPointer);
		rows.addEventListener('pointerleave', onLeave);
		rows.addEventListener('pointerdown', card.dismiss, true);
		rows.addEventListener('contextmenu', card.dismiss, true);
		rows.addEventListener('wheel', onWheel, { passive: true });
		rows.addEventListener('scroll', onScroll, { passive: true });
		return () => {
			rows.removeEventListener('pointerover', onPointer);
			rows.removeEventListener('pointermove', onPointer);
			rows.removeEventListener('pointerleave', onLeave);
			rows.removeEventListener('pointerdown', card.dismiss, true);
			rows.removeEventListener('contextmenu', card.dismiss, true);
			rows.removeEventListener('wheel', onWheel);
			rows.removeEventListener('scroll', onScroll);
			card.forget();
		};
	}, [card, rows, told]);
	// Rows come and go with a search and with a list read again, which the list's events do not say.
	useLayoutEffect(() => {
		if (card.target?.element.isConnected === false) card.forget();
	});
	const forget = useMemoizedFn(() => {
		wheeled.current = false;
		card.forget();
	});
	const keysOn = useMemoizedFn((conversationId: string) => {
		if (rows === null) return;
		const row = [...rows.querySelectorAll(ROW)]
			.map(rowOf)
			.find((one) => one?.key === conversationId);
		if (row === null || row === undefined) return;
		wheeled.current = false;
		row.element.scrollIntoView({ block: 'nearest' });
		scrolledTo.current = rows.scrollTop;
		card.pointerOn(row, 0);
	});
	return useMemo(() => ({ card, forget, keysOn }), [card, forget, keysOn]);
}
