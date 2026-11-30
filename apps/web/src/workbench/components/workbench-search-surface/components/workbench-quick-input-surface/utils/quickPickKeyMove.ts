import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';

import type { WorkbenchQuickPickMove } from '../../../model/movedQuickPickItem';

/** What a list key of a pick does to its active item; a page is as much of the list as shows. */
export type QuickPickKeyMove = WorkbenchQuickPickMove | 'next-page' | 'previous-page';

/** A pressed key and the modifier keys it was pressed with. */
interface QuickPickKey {
	readonly altKey: boolean;
	readonly ctrlKey: boolean;
	readonly key: string;
	readonly metaKey: boolean;
	readonly shiftKey: boolean;
}

/** A vertical arrow's move, whose modifier keys choose between items and sections. */
function arrowMove(
	{ altKey, ctrlKey, metaKey }: QuickPickKey,
	apple: boolean,
): 'item' | 'section' | 'section-or-item' | null {
	if (apple) {
		if (metaKey) return altKey || ctrlKey ? 'section' : 'section-or-item';
		return altKey ? null : 'item';
	}
	if (metaKey) return null;
	if (altKey) return ctrlKey ? 'section' : 'section-or-item';
	return 'item';
}

/**
 * VS Code's keys for a quick pick's list: the arrows, also with Control; PageUp and PageDown, also
 * with Control and Alt, and Command on a Mac; Control with Home and End, also with Alt, and Command
 * on a Mac; and to another section, Control+Alt or Alt with an arrow, or on a Mac Command with one,
 * also with Option or Control. Null for any other key, which the field keeps.
 */
export function quickPickKeyMove(
	event: QuickPickKey,
	platform: KeyboardShortcutPlatform,
): QuickPickKeyMove | null {
	const apple = platform === 'apple';
	const { ctrlKey, key, metaKey, shiftKey } = event;
	if (shiftKey) return null;
	switch (key) {
		case 'ArrowDown':
		case 'ArrowUp': {
			const move = arrowMove(event, apple);
			if (move === null) return null;
			const direction = key === 'ArrowDown' ? 'next' : 'previous';
			return move === 'item' ? direction : `${direction}-${move}`;
		}
		case 'End':
		case 'Home':
			if (!ctrlKey || (metaKey && !apple)) return null;
			return key === 'Home' ? 'first' : 'last';
		case 'PageDown':
		case 'PageUp':
			if (metaKey && !apple) return null;
			return key === 'PageDown' ? 'next-page' : 'previous-page';
		default:
			return null;
	}
}
