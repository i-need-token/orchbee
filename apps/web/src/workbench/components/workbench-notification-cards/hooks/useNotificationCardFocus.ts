import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchNotificationQueue } from '../model/WorkbenchNotificationQueue';

/**
 * Moves the focus on as a card leaves with it inside, as VS Code's notifications do: to the card after
 * it, else to the one before it, else back to the element that had it before a card did. Once that
 * element is gone, or `isCovered` says that what shows in front lies over it, `returnFocus` gives the
 * keys. The focus moves before what asked hears the answer, so what that opens takes it afterwards and
 * gives it back to an element that stays. Returns what hears the focus come to the cards, whose
 * elements name their cards in `data-notification-card`.
 */
export function useNotificationCardFocus(
	queue: WorkbenchNotificationQueue,
	cardsReference: React.RefObject<HTMLElement | null>,
	isCovered: (element: HTMLElement) => boolean,
	returnFocus: () => void,
): React.FocusEventHandler<HTMLElement> {
	const covered = useMemoizedFn(isCovered);
	const giveFocus = useMemoizedFn(returnFocus);
	const earlier = React.useRef<HTMLElement | null>(null);
	React.useEffect(
		() =>
			queue.subscribe(() => {
				// The cards are still in the document: one that left goes once React renders the rest.
				const region = cardsReference.current;
				const cards = Array.from(region?.children ?? []).filter(
					(card) => card instanceof HTMLElement,
				);
				const at = cards.findIndex((card) => card.contains(document.activeElement));
				if (region === null || at === -1) return;
				const shown = new Set(queue.getSnapshot().map(({ id }) => String(id)));
				const stays = (card: HTMLElement) => shown.has(card.dataset['notificationCard'] ?? '');
				const left = cards[at];
				if (left === undefined || stays(left)) return;
				const next = cards.slice(at + 1).find(stays) ?? cards.slice(0, at).filter(stays).at(-1);
				if (next !== undefined) {
					next.focus({ preventScroll: true });
					return;
				}
				const target = earlier.current;
				earlier.current = null;
				if (target?.isConnected === true && !covered(target)) target.focus({ preventScroll: true });
				// Nothing had it, or what had it takes it no more.
				if (region.contains(document.activeElement)) giveFocus();
			}),
		[cardsReference, covered, giveFocus, queue],
	);
	return useMemoizedFn((event: React.FocusEvent<HTMLElement>) => {
		const from = event.relatedTarget;
		// A window that gets the focus back says nothing of where it was.
		if (from instanceof HTMLElement && !event.currentTarget.contains(from)) earlier.current = from;
	});
}
