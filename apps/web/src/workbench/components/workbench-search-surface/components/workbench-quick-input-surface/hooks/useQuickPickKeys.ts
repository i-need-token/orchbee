import { useMemoizedFn } from '@orchbee/foundation/react';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import type { KeyboardEvent } from 'react';

import type {
	WorkbenchQuickInputSession,
	WorkbenchQuickInputSessions,
} from '../../../model/WorkbenchQuickInputSessions';
import type { WorkbenchQuickPickViewport } from '../../../model/WorkbenchQuickPickViewport';
import { quickPickKeyMove } from '../utils/quickPickKeyMove';
import { quickPickPageItem } from '../utils/quickPickPageItem';

interface QuickPickKeysOptions {
	readonly platform: KeyboardShortcutPlatform;
	readonly session: WorkbenchQuickInputSession;
	readonly sessions: WorkbenchQuickInputSessions;
	readonly viewport: WorkbenchQuickPickViewport;
}

/**
 * VS Code's list keys for a pick, which its field hands over: they move the active item by one, by
 * as much of the list as shows, to either end, or to another section. A section whose label is out
 * of sight then shows from its label on. Once the list scrolled the active item out of sight, the
 * first arrow only brings it back. Answers whether the key was one of them.
 */
export function useQuickPickKeys({
	platform,
	session,
	sessions,
	viewport,
}: QuickPickKeysOptions): (event: KeyboardEvent) => boolean {
	return useMemoizedFn((event: KeyboardEvent): boolean => {
		if (session.kind !== 'pick' || event.nativeEvent.isComposing) return false;
		const move = quickPickKeyMove(event, platform);
		if (move === null) return false;
		if (move === 'next-page' || move === 'previous-page') {
			const id = quickPickPageItem(viewport, move === 'next-page' ? 'next' : 'previous');
			if (id !== null) sessions.activate(session.id, id);
			return true;
		}
		if ((move === 'next' || move === 'previous') && !viewport.activeShows()) {
			viewport.revealActive();
			return true;
		}
		const moved = sessions.moveActive(session.id, move);
		if (moved === null) return true;
		if (move === 'first') viewport.scrollToEdge('start');
		else if (move === 'last') viewport.scrollToEdge('end');
		else if (move !== 'next' && move !== 'previous') viewport.scrollToSection(moved);
		return true;
	});
}
