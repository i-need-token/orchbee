import { useMemoizedFn } from '@orchbee/foundation/react';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import type { KeyboardEvent } from 'react';

import type { WorkbenchQuickPickMove } from '../model/movedQuickPickItem';
import type { WorkbenchQuickPickViewport } from '../model/WorkbenchQuickPickViewport';
import { quickPickKeyMove } from '../utils/quickPickKeyMove';
import { quickPickPageItem } from '../utils/quickPickPageItem';

interface QuickPickKeysOptions {
	/** Makes an item active. */
	readonly activate: (itemId: string) => void;
	/** Moves the active item, and answers which is active now; null while none is. */
	readonly move: (move: WorkbenchQuickPickMove) => string | null;
	readonly platform: KeyboardShortcutPlatform;
	readonly viewport: WorkbenchQuickPickViewport;
}

/**
 * VS Code's list keys for a search or pick box, which its field hands over: they move the active
 * item by one, by as much of the list as shows, to either end, or to another section. A section
 * whose label is out of sight then shows from its label on. Once the list scrolled the active item
 * out of sight, the first arrow only brings it back. Answers whether the key was one of them.
 */
export function useQuickPickKeys({
	activate,
	move: moveActive,
	platform,
	viewport,
}: QuickPickKeysOptions): (event: KeyboardEvent) => boolean {
	return useMemoizedFn((event: KeyboardEvent): boolean => {
		if (event.nativeEvent.isComposing) return false;
		const move = quickPickKeyMove(event, platform);
		if (move === null) return false;
		if (move === 'next-page' || move === 'previous-page') {
			const id = quickPickPageItem(viewport, move === 'next-page' ? 'next' : 'previous');
			if (id !== null) activate(id);
			return true;
		}
		if ((move === 'next' || move === 'previous') && !viewport.activeShows()) {
			viewport.revealActive();
			return true;
		}
		const moved = moveActive(move);
		if (moved === null) return true;
		if (move === 'first') viewport.scrollToEdge('start');
		else if (move === 'last') viewport.scrollToEdge('end');
		else if (move !== 'next' && move !== 'previous') viewport.scrollToSection(moved);
		return true;
	});
}
