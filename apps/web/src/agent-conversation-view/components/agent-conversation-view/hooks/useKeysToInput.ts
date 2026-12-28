import { useMemoizedFn } from '@orchbee/foundation/react';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';

import { TEXT_FIELD } from '../utils/text-field';
import { typesText } from '../utils/typesText';

/** Where a letter serves something else: another text field, find, or a card. */
const KEEPS_LETTERS = `${TEXT_FIELD}, [role="search"], [data-card]`;

interface KeysToInputOptions {
	/** The view's root. */
	readonly frame: RefObject<HTMLElement | null>;
	/** Moves the keys to the input box; false where none takes text. */
	readonly focusInput: () => boolean;
	readonly platform: KeyboardShortcutPlatform;
	/** Does what a key is a shortcut of the view for; false for nothing. */
	readonly runShortcut: (event: globalThis.KeyboardEvent, inText: boolean) => boolean;
	/** Hears of a key before anything in the view does; true for one that is for nothing else there. */
	readonly takeFirst: (event: globalThis.KeyboardEvent) => boolean;
}

/** What the view's root does with a key. */
interface KeysToInput {
	readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
	readonly onKeyDownCapture: (event: KeyboardEvent<HTMLElement>) => void;
}

/**
 * Takes the keys the view has a use for wherever they are in it: its shortcuts, and what the person
 * types or pastes where nothing takes it, which goes into the input box. What had the keys may go or
 * take no press any more, as a button that did what it is for: they fall to the page then, from where
 * the view that had them last still takes them.
 */
export function useKeysToInput({
	focusInput,
	frame,
	platform,
	runShortcut,
	takeFirst,
}: KeysToInputOptions): KeysToInput {
	const write = useMemoizedFn((event: globalThis.KeyboardEvent) => {
		// The browser types a key into what has the keys once this is over.
		if (typesText(event, platform)) focusInput();
	});
	const hadKeys = useRef(false);
	const fallen = useMemoizedFn((event: globalThis.KeyboardEvent) => {
		if (!hadKeys.current || event.defaultPrevented || event.target !== document.body) return;
		if (takeFirst(event) || runShortcut(event, false)) event.preventDefault();
		else write(event);
	});
	useEffect(() => {
		const moved = ({ target }: FocusEvent): void => {
			hadKeys.current = target instanceof Node && frame.current?.contains(target) === true;
		};
		document.addEventListener('focusin', moved);
		document.addEventListener('keydown', fallen);
		return () => {
			document.removeEventListener('focusin', moved);
			document.removeEventListener('keydown', fallen);
		};
	}, [fallen, frame]);
	const onKeyDownCapture = useMemoizedFn((event: KeyboardEvent<HTMLElement>) => {
		if (!takeFirst(event.nativeEvent)) return;
		event.preventDefault();
		event.stopPropagation();
	});
	const onKeyDown = useMemoizedFn((event: KeyboardEvent<HTMLElement>) => {
		const { currentTarget, nativeEvent, target } = event;
		const at = target instanceof Element ? target : null;
		if (runShortcut(nativeEvent, at !== null && at.closest(TEXT_FIELD) !== null)) {
			event.preventDefault();
			return;
		}
		// A popup's keys come here too, though it stands elsewhere in the page.
		if (event.defaultPrevented || at === null || !currentTarget.contains(at)) return;
		if (at.closest(KEEPS_LETTERS) === null) write(nativeEvent);
	});
	return { onKeyDown, onKeyDownCapture };
}
