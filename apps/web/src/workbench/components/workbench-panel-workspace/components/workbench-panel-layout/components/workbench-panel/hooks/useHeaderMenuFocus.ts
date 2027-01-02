import * as React from 'react';

import type { PanelConversationHeading } from '../../../../../model/PanelConversationHeading';

/**
 * Where a chosen row of a header's menu leaves the keys once the menu closes: in the conversation, or
 * `kept` by what the row opened, such as a split's new terminal or a find box.
 */
type KeysAfterMenu = 'conversation' | 'kept';

interface HeaderMenuFocus {
	/** Where the keys go as the menu closes, for its `finalFocus`. */
	readonly finalFocus: () => boolean | HTMLElement;
	/** Hears where the chosen row leaves the keys; null for where they were. */
	readonly leavesKeys: (where: KeysAfterMenu | null) => void;
}

/**
 * Leaves the keys where a row of a header's menu leads as the menu closes: in the `conversation` the
 * header names, or with what the row opened, a dialog such as Rename's included. Base UI returns focus
 * unconditionally for a callback, so returning it to the header would undo any of them, and the page
 * around the open menu takes none before it closes.
 */
export function useHeaderMenuFocus(
	header: React.RefObject<HTMLElement | null>,
	conversation: PanelConversationHeading | undefined,
): HeaderMenuFocus {
	const keysAfterMenu = React.useRef<KeysAfterMenu | null>(null);
	return {
		finalFocus: () => {
			const after = keysAfterMenu.current;
			keysAfterMenu.current = null;
			const dialog =
				header.current?.ownerDocument.querySelector('[role="dialog"], [role="alertdialog"]') ??
				null;
			if (dialog !== null || after === 'kept') return false;
			if (after === 'conversation') return conversation?.current()?.keysHolder() ?? false;
			return true;
		},
		leavesKeys: (where) => {
			keysAfterMenu.current = where;
		},
	};
}
