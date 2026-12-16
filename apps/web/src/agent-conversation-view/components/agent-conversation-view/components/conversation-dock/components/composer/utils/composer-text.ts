/** `first` with `rest` after it, a blank line between, or `first` alone where `rest` is blank. */
export function joinBefore(first: string, rest: string): string {
	if (rest.trim() === '') return first;
	if (first.trim() === '') return rest;
	return `${first.trimEnd()}\n\n${rest.trimStart()}`;
}

/** What the person typed after `@` or at the start of the message after `/`, up to the caret. */
export interface SuggestionTrigger {
	readonly trigger: '/' | '@';
	readonly query: string;
	/** Where the `@` or `/` stands, which a chosen suggestion replaces up to the caret. */
	readonly start: number;
}

/** A mention starts the text or follows a space, and runs to the caret without a space. */
const MENTION = /(?:^|\s)@([^\s@]*)$/u;
/** A command is the message's start, a word after `/` without a space. */
const COMMAND = /^\/(\S*)$/u;

/** What the text holds before the caret that the Agent lists suggestions for; null for nothing. */
export function suggestionTrigger(
	text: string,
	caret: number,
	offers: { readonly mentions: boolean; readonly commands: boolean },
): SuggestionTrigger | null {
	const before = text.slice(0, caret);
	if (offers.commands) {
		const command = COMMAND.exec(before);
		if (command !== null) return { query: command[1] ?? '', start: 0, trigger: '/' };
	}
	if (offers.mentions) {
		const mention = MENTION.exec(before);
		if (mention !== null) {
			const query = mention[1] ?? '';
			return { query, start: caret - query.length - 1, trigger: '@' };
		}
	}
	return null;
}

/** Where a whole mention stands in the text. */
export interface TextRange {
	readonly start: number;
	readonly end: number;
}

/**
 * The mention among `mentions` that a deletion at `caret` would cut into: one the caret stands in or
 * just after for Backspace, in or just before for Delete. A mention is whole only where it starts the
 * text or follows a space, and ends it or comes before one.
 */
export function mentionAt(
	text: string,
	caret: number,
	mentions: Iterable<string>,
	direction: 'backward' | 'forward',
): TextRange | null {
	for (const mention of mentions) {
		let start = text.indexOf(mention);
		while (start !== -1) {
			const end = start + mention.length;
			const whole =
				(start === 0 || /\s/u.test(text.charAt(start - 1))) &&
				(end === text.length || /\s/u.test(text.charAt(end)));
			const touches =
				direction === 'backward' ? caret > start && caret <= end : caret >= start && caret < end;
			if (whole && touches) return { end, start };
			start = text.indexOf(mention, start + 1);
		}
	}
	return null;
}
