import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { Popover, PopoverContent } from '@orchbee/ui/components';
import { useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';

import type {
	ConversationEarlierListing,
	ConversationEarlierPicker,
} from '../../../../types/conversation-switches';
import { EarlierList, type EarlierListKeys } from './components/earlier-list/EarlierList';
import { placeAt } from './utils/placeAt';
import styles from './EarlierConversations.module.css';

interface EarlierConversationsProps {
	/** Gives the input box the keys, or the conversation where the box takes none. */
	readonly focusComposer: () => void;
	readonly listing: ConversationEarlierListing;
	/** Opens the Agent's page of all its conversations; null for none. */
	readonly manage: (() => void) | null;
	readonly now: () => number;
	readonly picker: ConversationEarlierPicker;
	readonly platform: KeyboardShortcutPlatform;
	/** Whether the person works with a finger, whose tap alone puts the keys in a text field. */
	readonly touch: boolean;
}

type OpenChange = Parameters<NonNullable<ComponentProps<typeof Popover>['onOpenChange']>>;

/** Rows that come and go leave the popup on its side, as high as that has room for. */
const STAYS = { align: 'shift', side: 'none' } as const;

/**
 * The list of the Agent's conversations, in a popup where the person asked for it: under the button
 * they pressed or whose menu they took it from, or above the input box. It closes on Escape, on a
 * press beside it and once one was picked, and then gives the keys back to where they came from, or
 * to the input box where the Agent goes to another conversation here.
 */
export function EarlierConversations({
	focusComposer,
	listing,
	manage,
	now,
	picker,
	platform,
	touch,
}: EarlierConversationsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const root = useRef<HTMLDivElement>(null);
	const search = useRef<HTMLInputElement>(null);
	const { close, place } = picker;
	// Where it was open last, which it stays at while it fades out.
	const [last, setLast] = useState(place);
	if (place !== null && place !== last) setLast(place);
	const shownAt = place ?? last;
	const at = shownAt?.at ?? null;
	const inInput = shownAt?.kind === 'input';
	// Another press opens it anew, where there may be other room by then.
	const stand = useMemo(
		() =>
			shownAt === null ? null : placeAt(shownAt.at, shownAt.kind === 'input' ? 'top' : 'bottom'),
		[shownAt],
	);
	const giveKeysBack = useMemoizedFn(() => {
		if (at !== null && !inInput) {
			at.focus({ preventScroll: true });
			// The button may have gone with a header that folded.
			if (document.activeElement === at) return;
		}
		focusComposer();
	});
	const done = useMemoizedFn((keys: EarlierListKeys) => {
		if (keys === 'back') giveKeysBack();
		else if (keys === 'input') focusComposer();
		close();
	});
	const openChanged = useMemoizedFn((...[open, details]: OpenChange) => {
		if (open) return;
		const { event, reason } = details;
		const to =
			reason === 'focus-out' && 'relatedTarget' in event ? event.relatedTarget : event.target;
		// The button that opened it closes it too, where it would open again after closing here.
		if (shownAt?.kind === 'button' && to instanceof Node && at?.contains(to) === true) {
			details.cancel();
			if (reason !== 'focus-out') giveKeysBack();
			return;
		}
		close();
		if (reason === 'focus-out') return;
		const { activeElement, body } = document;
		// A press beside it may have given the keys to what was pressed.
		if (
			activeElement === null ||
			activeElement === body ||
			root.current?.contains(activeElement) === true
		) {
			giveKeysBack();
		}
	});
	if (stand === null) return null;
	return (
		<Popover open={place !== null} onOpenChange={openChanged}>
			<PopoverContent
				align={inInput ? 'start' : 'end'}
				anchor={stand.anchor}
				aria-label={intl.formatMessage(agentConversationNavigationMessages.earlierLabel)}
				className={styles['popup']}
				collisionAvoidance={STAYS}
				finalFocus={false}
				initialFocus={touch ? root : search}
				side={stand.side}
				// The conversation behind it has a menu of its own.
				onContextMenu={(event) => event.stopPropagation()}
			>
				<EarlierList
					above={stand.side === 'top'}
					listing={listing}
					manage={manage}
					now={now}
					platform={platform}
					root={root}
					search={search}
					touch={touch}
					onDone={done}
				/>
			</PopoverContent>
		</Popover>
	);
}
