import { describe, expect, it } from 'vitest';

import { quotesApart, withQuotes, type QuotedMessage } from '../message-quotes';

describe('a message that quotes texts', () => {
	it.each<readonly [string, QuotedMessage, boolean]>([
		['one quote before words', { quotes: ['a line'], words: 'Why?' }, false],
		['quotes alone', { quotes: ['one', 'two'], words: '' }, false],
		[
			'empty lines, marks and spaces within a quote',
			{ quotes: ['first\n\n> nested\n   indented', '-  old\n+  new'], words: 'One\n\n> mine\nTwo' },
			false,
		],
		['words that start with a space', { quotes: ['a line'], words: ' !ls is a command' }, false],
		[
			'a command, which stays first',
			{ quotes: ['one\n\nmore', 'two'], words: '/goal do it' },
			true,
		],
	])('comes apart into the same quotes and words: %s', (_name, message, command) => {
		expect(quotesApart(withQuotes(message, command), command)).toEqual(message);
	});

	it('leaves lines the person marked by hand among their words where words go on right after them', () => {
		const text = '> said before\nand my answer to it';

		expect(quotesApart(text, false)).toEqual({ quotes: [], words: text });
	});
});
