import { useMemoizedFn } from '@orchbee/foundation/react';
import { useTooltipDelay } from '@orchbee/ui/components';
import { useEffect, useRef, useState, type FocusEvent, type PointerEvent } from 'react';

import { isCutShort } from '../utils/isCutShort';

/** The attribute of a title that its line may cut short, such as a step's. */
const LINE_TITLE = '[data-line-title]';
/** What the keys reach that holds a title: a row, or a line that opens. */
const TITLE_HOLDER = '[data-row-key], [role="button"]';

/** A title the list's tooltip names whole, and its whole text. */
export interface ShownTitle {
	readonly title: HTMLElement;
	readonly text: string;
}

/** The list's one tooltip for titles cut short, and what moves it. */
interface TitleTooltip {
	/** The title the tooltip names; null while it is closed. */
	readonly shown: ShownTitle | null;
	/** Takes the list's pointer moves: a title under the pointer opens once the delay passes. */
	readonly pointerOver: (event: PointerEvent<HTMLElement>) => void;
	/** Takes the list's focus: a row or a line the keys reach opens at once. */
	readonly focus: (event: FocusEvent<HTMLElement>) => void;
	readonly close: () => void;
}

/**
 * The one tooltip of a conversation's list, which names a title whole while its line cuts it short,
 * so that a row draws no tooltip of its own. The pointer resting on a title opens it once the
 * tooltips' delay passes, and each title it moves onto waits the whole delay again; a row or a line
 * the keys reach opens it at once. The pointer moving off, the keys moving on, a scroll, a press or
 * Escape close it.
 */
export function useTitleTooltip(): TitleTooltip {
	const delay = useTooltipDelay();
	const [shown, setShown] = useState<ShownTitle | null>(null);
	/** The title under the pointer, waiting for the delay to pass. */
	const hovered = useRef<HTMLElement | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	useEffect(() => () => clearTimeout(timer.current), []);
	const show = (title: HTMLElement): void => {
		if (title.isConnected && isCutShort(title)) setShown({ text: title.textContent, title });
	};
	const close = useMemoizedFn(() => {
		clearTimeout(timer.current);
		hovered.current = null;
		setShown(null);
	});
	const pointerOver = useMemoizedFn((event: PointerEvent<HTMLElement>) => {
		if (event.pointerType !== 'mouse') return;
		const { target } = event;
		const title = target instanceof Element ? target.closest<HTMLElement>(LINE_TITLE) : null;
		if (title === hovered.current) return;
		close();
		if (title === null) return;
		hovered.current = title;
		timer.current = setTimeout(() => show(title), delay);
	});
	const focus = useMemoizedFn((event: FocusEvent<HTMLElement>) => {
		const { target } = event;
		close();
		if (!target.matches(TITLE_HOLDER) || !target.matches(':focus-visible')) return;
		const title = target.querySelector<HTMLElement>(LINE_TITLE);
		if (title !== null) show(title);
	});
	return { close, focus, pointerOver, shown };
}
