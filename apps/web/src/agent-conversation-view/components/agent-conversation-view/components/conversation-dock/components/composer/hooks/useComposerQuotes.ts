import { useMemoizedFn } from '@orchbee/foundation/react';
import { useRef, useState } from 'react';

import { plainText } from '../../../../../utils/plainText';
import type { ComposerQuote } from '../types/composer-parts';

/** What the next message quotes of the conversation. */
interface ComposerQuotes {
	/** The quotes in order, the same list while it holds the same. */
	readonly items: readonly ComposerQuote[];
	/** The quoted texts as last changed, before they show. */
	readonly texts: () => readonly string[];
	/** Quotes a text after the others; nothing for one that is blank. */
	readonly add: (text: string) => void;
	/** Quotes the texts of a message that comes back, before the others, as its words go. */
	readonly putBefore: (texts: readonly string[]) => void;
	/** Has the message quote these alone, and tells how the box holds them. */
	readonly replace: (texts: readonly string[]) => readonly ComposerQuote[];
	readonly remove: (key: number) => void;
}

/** Shared, so that a message that quotes nothing has the same list each time. */
const NO_QUOTES: readonly ComposerQuote[] = [];

/** A text as the person sees it, without the blank lines around it. */
function quotable(text: string): string {
	return plainText(text)
		.replace(/^(?:[^\S\n]*\n)+/u, '')
		.trimEnd();
}

/**
 * The texts of the conversation the person quotes in the next message, which the input box shows
 * above what they type. `changed` hears of one the person added or took out.
 */
export function useComposerQuotes(changed: () => void): ComposerQuotes {
	const [items, setItems] = useState(NO_QUOTES);
	/** The quotes as last changed, for several messages that come back before the box shows them. */
	const newest = useRef(NO_QUOTES);
	const serial = useRef(0);
	const keep = (next: readonly ComposerQuote[]): readonly ComposerQuote[] => {
		newest.current = next.length === 0 ? NO_QUOTES : next;
		setItems(newest.current);
		return newest.current;
	};
	const asQuotes = (texts: readonly string[]): readonly ComposerQuote[] =>
		texts.map((text) => {
			serial.current += 1;
			return { key: serial.current, text };
		});
	const texts = useMemoizedFn(() => newest.current.map(({ text }) => text));
	const add = useMemoizedFn((text: string) => {
		const quoted = quotable(text);
		if (quoted === '') return;
		keep([...newest.current, ...asQuotes([quoted])]);
		changed();
	});
	const putBefore = useMemoizedFn((before: readonly string[]) => {
		if (before.length > 0) keep([...asQuotes(before), ...newest.current]);
	});
	const replace = useMemoizedFn((others: readonly string[]) => keep(asQuotes(others)));
	const remove = useMemoizedFn((key: number) => {
		keep(newest.current.filter((quote) => quote.key !== key));
		changed();
	});
	return { add, items, putBefore, remove, replace, texts };
}
