import { useMemoizedFn } from '@orchbee/foundation/react';
import { isKeyboardShortcutModifierCode } from '@orchbee/keyboard-shortcuts';
import { useEffect, useRef, useState, type RefObject } from 'react';

import type { MessageQuotes } from '../components/conversation-dock/types/dock-parts';
import { selectedRange } from '../utils/selection-place';

/** How long a selection made with the keys rests before its bar shows, in ms. */
const KEYS_REST = 350;
/** How long after a double click one more may come, which selects more, in ms. */
const NEXT_CLICK = 300;
const BAR = '[data-slot="selection-bar"]';
/** What a press does something else with than select. */
const CONTROL = 'a, button, input, textarea, [role="button"]';

/** Has what the bar stands at move again, told what ended the bar: a press, or null for anything else. */
type LetGo = (press: PointerEvent | null) => void;

interface SelectionBarOptions {
	/** What shows the texts: a view's root, or the window of a turn's changes. */
	readonly frame: RefObject<HTMLElement | null>;
	/**
	 * Keeps a place where it is while the person selects from it and while the bar stands at it; absent
	 * where nothing moves by itself.
	 */
	readonly keepAt?: (place: Element) => LetGo;
	readonly quotes: MessageQuotes;
}

/** The bar of what is selected in a frame, as long as it stands. */
interface SelectionBarHandle {
	/** Puts a text into the next message; null where there is no input box that takes one. */
	readonly add: ((text: string) => void) | null;
	readonly end: () => void;
	readonly stands: boolean;
}

function nothingHeld(): void {
	// Where nothing moves by itself, nothing has to go on.
}

/** Where the document's selection begins and ends, by which one is told from another. */
function selectionEnds(): readonly (Node | number | null)[] {
	const selection = document.getSelection();
	if (selection === null) return [];
	const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
	return [anchorNode, anchorOffset, focusNode, focusOffset];
}

/**
 * Shows the bar of what the person selected in a conversation: once they let go of the mouse, or once
 * a selection made with the keys rests. A finger has the system's own. It goes with the selection, by
 * a press beside it, and by any key but those that copy or do nothing alone, of which Escape does no
 * more than that; it takes neither the keys nor the selection.
 */
export function useSelectionBar({
	frame,
	keepAt,
	quotes,
}: SelectionBarOptions): SelectionBarHandle {
	const [bar, setBar] = useState<{ readonly takesQuotes: boolean } | null>(null);
	/** Null while no bar stands. */
	const letGo = useRef<LetGo | null>(null);
	const add = useMemoizedFn((text: string) => quotes.addQuote(text));
	const end = useMemoizedFn((press: PointerEvent | null = null) => {
		letGo.current?.(press);
		letGo.current = null;
		setBar(null);
	});
	const show = useMemoizedFn(() => {
		const range = frame.current === null ? null : selectedRange(frame.current);
		if (range === null || document.getSelection()?.toString().trim() === '') return;
		const { startContainer: start } = range;
		const place = start instanceof Element ? start : start.parentElement;
		if (letGo.current === null && place !== null) letGo.current = keepAt?.(place) ?? nothingHeld;
		setBar({ takesQuotes: quotes.takesQuotes() });
	});
	useEffect(() => {
		const listening = new AbortController();
		const { signal } = listening;
		const before = { capture: true, signal };
		let timer: ReturnType<typeof setTimeout> | undefined;
		/** Whether the last key was one that selects, as an arrow with Shift. */
		let byKeys = false;
		/** What was selected as the mouse was pressed in the frame; null while it is not. */
		let pressedAt: ReturnType<typeof selectionEnds> | null = null;
		/** Has the place the mouse was pressed at move again; null while it is not. */
		let release: LetGo | null = null;
		const released = (): void => {
			release?.(null);
			release = null;
		};
		document.addEventListener(
			'pointerdown',
			(event) => {
				const { button, pointerType, target } = event;
				const at = target instanceof Element ? target : null;
				if (at !== null && at.closest(BAR) !== null) return;
				clearTimeout(timer);
				byKeys = false;
				const selects = button === 0 && pointerType !== 'touch';
				pressedAt = selects && frame.current?.contains(at) === true ? selectionEnds() : null;
				released();
				end(event);
				if (at === null || pressedAt === null || at.closest(CONTROL) !== null) return;
				release = keepAt?.(at) ?? null;
			},
			before,
		);
		document.addEventListener(
			'mouseup',
			({ detail }) => {
				const selected = pressedAt;
				pressedAt = null;
				if (selected === null) return;
				// A press on what is selected clears it only after this, but not one on a link in it, whose
				// own bar shows then.
				timer = setTimeout(
					() => {
						const ends = selectionEnds();
						if (ends.some((place, index) => place !== selected[index])) show();
						released();
					},
					detail > 1 ? NEXT_CLICK : 0,
				);
			},
			before,
		);
		document.addEventListener(
			'selectionchange',
			() => {
				if (frame.current === null || selectedRange(frame.current) === null) end();
				else if (byKeys) {
					clearTimeout(timer);
					timer = setTimeout(show, KEYS_REST);
				}
			},
			{ signal },
		);
		window.addEventListener(
			'keydown',
			(event) => {
				const { code, ctrlKey, isComposing, key, metaKey, shiftKey } = event;
				if (isComposing || isKeyboardShortcutModifierCode(code)) return;
				if ((ctrlKey || metaKey) && (key.toLowerCase() === 'c' || key === 'Insert')) return;
				clearTimeout(timer);
				if (pressedAt === null) released();
				byKeys = shiftKey;
				if (letGo.current === null) return;
				if (key === 'Escape') {
					event.preventDefault();
					event.stopPropagation();
				}
				end();
			},
			before,
		);
		const leave = (): void => {
			released();
			end();
		};
		// A press in a web page of the window, which keeps its events, or a way out of the window.
		window.addEventListener('blur', leave, { signal });
		// What was selected is dragged elsewhere, which ends with no mouse button let go.
		window.addEventListener('dragend', released, before);
		return () => {
			listening.abort();
			clearTimeout(timer);
			leave();
		};
	}, [end, frame, keepAt, show]);
	return { add: bar?.takesQuotes === true ? add : null, end, stands: bar !== null };
}
