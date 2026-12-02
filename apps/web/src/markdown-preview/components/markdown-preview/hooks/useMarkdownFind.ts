import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type KeyboardEvent,
	type RefObject,
} from 'react';

import { MarkdownFinder } from '../../../MarkdownFinder';

interface MarkdownFindOptions {
	/** Whether all of the document shows; until it does, finding in it waits. */
	readonly complete: boolean;
	/** The element that holds what the document shows as. */
	readonly content: RefObject<HTMLElement | null>;
	readonly scroller: RefObject<HTMLElement | null>;
}

/** A preview's find, and what its box shows. */
export interface MarkdownFindView {
	/** Closes the box, which leaves the match selected and the keys in the preview. */
	readonly close: () => void;
	/** Whether the text has matches to go to. */
	readonly found: boolean;
	readonly input: RefObject<HTMLInputElement | null>;
	/** Takes Esc while the box is open, from the box and from the preview. */
	readonly onKeyDown: (event: KeyboardEvent) => void;
	readonly open: boolean;
	readonly query: string;
	/** Takes the text as the person leaves it, and finds it unless an input method still composes. */
	readonly setQuery: (query: string, composing: boolean) => void;
	/** Opens the box, which takes the keys with its text selected. */
	readonly show: () => void;
	readonly step: (direction: 'next' | 'previous') => void;
}

/** How long VS Code's find leaves the person to type on. */
const TYPING_MILLISECONDS = 200;

/**
 * VS Code's find in a Markdown preview: a text is found as the person types it, and the box keeps it
 * while it is closed, for the next time the box opens, which finds nothing by itself.
 */
export function useMarkdownFind({
	complete,
	content,
	scroller,
}: MarkdownFindOptions): MarkdownFindView {
	const [found, setFound] = useState(false);
	const [open, setOpen] = useState(false);
	const [query, setQueryState] = useState('');
	/** While the box is open. */
	const finder = useRef<MarkdownFinder | null>(null);
	const input = useRef<HTMLInputElement>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const takeKeys = useMemoizedFn(() => {
		input.current?.focus({ preventScroll: true });
		input.current?.select();
	});
	useLayoutEffect(() => {
		if (open) takeKeys();
	}, [open, takeKeys]);
	useEffect(
		() => () => {
			clearTimeout(timer.current);
			finder.current?.dispose();
			finder.current = null;
		},
		[],
	);
	useEffect(() => {
		finder.current?.setComplete(complete);
	}, [complete]);
	const show = useMemoizedFn(() => {
		if (open) {
			takeKeys();
			return;
		}
		if (content.current === null || scroller.current === null) return;
		finder.current = new MarkdownFinder(content.current, scroller.current, complete, setFound);
		setOpen(true);
	});
	const close = useMemoizedFn(() => {
		clearTimeout(timer.current);
		// The box's own selection goes with its keys.
		scroller.current?.focus({ preventScroll: true });
		finder.current?.select();
		finder.current?.dispose();
		finder.current = null;
		setFound(false);
		setOpen(false);
	});
	const onKeyDown = useMemoizedFn((event: KeyboardEvent) => {
		const modified = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
		if (!open || event.key !== 'Escape' || modified || event.nativeEvent.isComposing) return;
		event.preventDefault();
		close();
	});
	const setQuery = useMemoizedFn((next: string, composing: boolean) => {
		setQueryState(next);
		clearTimeout(timer.current);
		if (composing) return;
		if (next === '') finder.current?.stop();
		else timer.current = setTimeout(() => finder.current?.start(next), TYPING_MILLISECONDS);
	});
	const step = useMemoizedFn((direction: 'next' | 'previous') => {
		clearTimeout(timer.current);
		if (query !== '') finder.current?.step(query, direction);
		input.current?.focus({ preventScroll: true });
	});
	return { close, found, input, onKeyDown, open, query, setQuery, show, step };
}
