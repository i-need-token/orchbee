import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	isKeyboardShortcutModifierCode,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';
import { useMemo, useRef, type RefObject } from 'react';

import { conversationShortcutAction } from '../../../agent-conversation-shortcuts';
import type { ConversationActions } from '../../../agent-conversation-view-ports';

interface ControlCOptions {
	/** Does with the key what the conversation does now; false for nothing. */
	readonly interrupt: () => boolean;
	readonly noteGoingOn: ConversationActions['noteGoingOn'] | undefined;
	readonly platform: KeyboardShortcutPlatform;
}

/**
 * Whether a key went to a dialog the view opened, as a picture shown large, which covers what would
 * say that the next one ends the Agent.
 */
function overView({ target }: KeyboardEvent): boolean {
	return target instanceof Element && target.closest('[data-slot="dialog-content"]') !== null;
}

/** The person's Ctrl+C in the view, and what they do there beside it. */
interface ControlC {
	/** Whether it is the last that the person did in the view. */
	readonly pressedLast: RefObject<boolean>;
	/** Takes a key before anything in the view does; true for a Ctrl+C that the conversation has. */
	readonly takeKey: (event: KeyboardEvent) => boolean;
	/** Takes a press, or what comes in without a key, as text that is dictated or pasted from a menu. */
	readonly takePress: () => void;
}

/**
 * Gives the conversation the person's Ctrl+C wherever the keys are in the view, as a terminal does,
 * where it copies no text, and tells it of everything else the person does there.
 */
export function useControlC({ interrupt, noteGoingOn, platform }: ControlCOptions): ControlC {
	const pressedLast = useRef(false);
	const takePress = useMemoizedFn(() => {
		pressedLast.current = false;
		noteGoingOn?.();
	});
	const takeKey = useMemoizedFn((event: KeyboardEvent): boolean => {
		if (conversationShortcutAction(event, platform, true) === 'interrupt' && !overView(event)) {
			pressedLast.current = interrupt();
			return pressedLast.current;
		}
		// A modifier may be the start of the next one, and a key held down was pressed once.
		if (!event.repeat && !isKeyboardShortcutModifierCode(event.code)) takePress();
		return false;
	});
	return useMemo(() => ({ pressedLast, takeKey, takePress }), [takeKey, takePress]);
}
