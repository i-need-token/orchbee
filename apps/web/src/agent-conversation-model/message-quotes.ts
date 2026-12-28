/** A person's message as an input box holds it: what it quotes, apart from their own words. */
export interface QuotedMessage {
	/** The texts it quotes, in order, each without the marks that make it a quote. */
	readonly quotes: readonly string[];
	readonly words: string;
}

/** A line of a quote as `withQuotes` marks one, an empty one too. */
const QUOTED_LINE = /^>(?: |$)/u;
const MARK = /^> ?/u;
/** Shared, so that a message that quotes nothing changes nothing between draws. */
const NOTHING_QUOTED: readonly string[] = [];

/**
 * A message that quotes texts, as Markdown writes it and the Agents read it: each quote in lines that
 * start with `>`, and an empty line after it. The quotes come before the words, but behind those of
 * a `command` of the Agent's, which is one only where the message starts with it.
 */
export function withQuotes({ quotes, words }: QuotedMessage, command: boolean): string {
	if (quotes.length === 0) return words;
	const marked = quotes
		.map((quote) =>
			quote
				.split('\n')
				.map((line) => (line === '' ? '>' : `> ${line}`))
				.join('\n'),
		)
		.join('\n\n');
	if (words.trim() === '') return marked;
	return command ? `${words}\n\n${marked}` : `${marked}\n\n${words}`;
}

/** The runs of quoted lines that `lines` start with, each before an empty line or the end; the rest. */
function leadingQuotes(lines: readonly string[]): {
	readonly rest: readonly string[];
	readonly runs: readonly (readonly string[])[];
} {
	const runs: (readonly string[])[] = [];
	let at = 0;
	for (;;) {
		let end = at;
		while (QUOTED_LINE.test(lines[end] ?? '')) end += 1;
		// Words right beside marked lines go with them, as a person writes such lines by hand.
		if (end === at || (lines[end] ?? '').trim() !== '') return { rest: lines.slice(at), runs };
		runs.push(lines.slice(at, end));
		at = end;
		while (at < lines.length && (lines[at] ?? '').trim() === '') at += 1;
	}
}

/**
 * What a message quotes, apart from its words: the quotes it starts with, or for a `command` those it
 * ends with. A message put together by `withQuotes` comes apart into the same quotes and words again;
 * lines marked anywhere else are among the words.
 */
export function quotesApart(text: string, command: boolean): QuotedMessage {
	const whole = command ? text.trimEnd() : text;
	const outermost = command ? whole.slice(whole.lastIndexOf('\n') + 1) : whole;
	if (!outermost.startsWith('>')) return { quotes: NOTHING_QUOTED, words: text };
	/** The lines from the end that the quotes are at. */
	const inward = (lines: readonly string[]): readonly string[] =>
		command ? [...lines].reverse() : lines;
	const { rest, runs } = leadingQuotes(inward(whole.split('\n')));
	if (runs.length === 0) return { quotes: NOTHING_QUOTED, words: text };
	const quotes = runs.map((run) =>
		inward(run)
			.map((line) => line.replace(MARK, ''))
			.join('\n'),
	);
	return { quotes: command ? quotes.reverse() : quotes, words: inward(rest).join('\n') };
}

/** What a message quotes at its start and at its end, with its words between them. */
export function quotesAround(text: string): {
	readonly after: readonly string[];
	readonly before: readonly string[];
	readonly words: string;
} {
	const { quotes: before, words: rest } = quotesApart(text, false);
	const { quotes: after, words } = quotesApart(rest, true);
	return { after, before, words };
}

/** What says in a line what a message is about: the person's own words, or else what it quotes. */
export function ownWords(text: string): string {
	const { before, words } = quotesAround(text);
	return words.trim() === '' ? (before[0] ?? text) : words;
}
