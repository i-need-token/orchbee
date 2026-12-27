import { AnchoredHoverCard } from '@orchbee/ui/components';
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';

import type { ConversationEarlier } from '../../../../../../agent-conversation-view-ports';
import { ConversationEnd } from './components/conversation-end/ConversationEnd';
import type { ConversationHover } from './hooks/useConversationHover';
import { anchorBeside, sideWithRoom } from './utils/beside-list';

interface ConversationCardProps {
	/** The list's hover, which says whose card shows. */
	readonly card: ConversationHover['card'];
	readonly conversations: readonly ConversationEarlier[];
	/** Selects what holds the list, beside which the card stands. */
	readonly holder: string;
	readonly now: () => number;
}

/**
 * The one card of a list of conversations, beside the row the pointer or the keys stay on: how the
 * conversation ended, so that the person knows it again without opening it.
 */
export function ConversationCard({
	card,
	conversations,
	holder,
	now,
}: ConversationCardProps): ReactNode {
	const view = useSyncExternalStore(card.subscribe, card.getSnapshot);
	const row = view?.target.element;
	const place = useMemo(
		() =>
			row === undefined
				? null
				: { anchor: anchorBeside(row, holder), side: sideWithRoom(row, holder) ?? 'right' },
		[holder, row],
	);
	const conversation = conversations.find(({ id }) => id === view?.target.key);
	if (view === null || place === null || conversation === undefined) return null;
	return (
		<AnchoredHoverCard
			anchor={place.anchor}
			focused={false}
			kind='card'
			open={view.open}
			side={place.side}
			onClose={card.dismiss}
			onPointerInside={card.pointerInside}
		>
			<ConversationEnd conversation={conversation} now={now()} />
		</AnchoredHoverCard>
	);
}
