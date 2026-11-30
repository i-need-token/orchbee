import { describe, expect, it } from 'vitest';

import { TextSearchReplacement, type TextSearchReplaceInput } from '../text-search-replace';

const LITERAL = { caseSensitive: false, multiline: false, regex: false, wholeWord: false };
const REGEX = { ...LITERAL, regex: true };

/** What replaces `matched`, found with `pattern`, by the box's `text`, among `context`. */
function replaced(
	query: typeof LITERAL & { readonly multiline?: boolean },
	pattern: string,
	text: string,
	matched: string,
	context = matched,
	preserveCase = false,
): string {
	const input: TextSearchReplaceInput = { pattern: text, preserveCase };
	return new TextSearchReplacement({ ...query, pattern }, input).textFor(matched, context);
}

// VS Code's `ReplacePattern` for the Search view, as section 8 of the search notes records it.
describe('the text that replaces a match', () => {
	it('is the box’s text as it is without a regular expression', () => {
		expect(replaced(LITERAL, 'a', '$1\\n$0', 'a')).toBe('$1\\n$0');
	});

	it('reads escapes and names parts of the match with a regular expression', () => {
		expect(replaced(REGEX, '(\\w+) (\\w+)', '$2\\t$1', 'hello world')).toBe('world\thello');
		expect(replaced(REGEX, '\\w+', '[$0]\\n\\\\', 'abc')).toBe('[abc]\n\\');
	});

	it('inserts what names no part as it is', () => {
		expect(replaced(REGEX, '(a)', '$$1', 'a')).toBe('$$1');
		expect(replaced(REGEX, '(a)', '\\$1', 'a')).toBe('\\$1');
		expect(replaced(REGEX, '(a)', '$100', 'a')).toBe('$100');
		expect(replaced(REGEX, '(a)', '$&!', 'a')).toBe('$&!');
	});

	it('changes the case of the part each case operation stands before', () => {
		expect(replaced(REGEX, '(\\w+)', '\\u$1', 'hello')).toBe('Hello');
		expect(replaced(REGEX, '(\\w+)', '\\U$1!', 'hello')).toBe('HELLO!');
		expect(replaced(REGEX, '(\\w+)', '\\u\\L$1', 'fOO')).toBe('Foo');
		expect(replaced(REGEX, '(\\w+)', '\\l\\U$1', 'Abc')).toBe('aBC');
		expect(replaced(REGEX, '(x?)a', '\\u$1b', 'a')).toBe('\\ub');
	});

	it('keeps the case of the text it replaces with Preserve Case', () => {
		const preserving = (matched: string, text: string): string =>
			replaced(LITERAL, matched, text, matched, matched, true);
		expect(preserving('FOO', 'bar')).toBe('BAR');
		expect(preserving('foo', 'BAR')).toBe('bar');
		expect(preserving('Foo', 'bar')).toBe('Bar');
		expect(preserving('fOO', 'Bar')).toBe('bar');
		expect(preserving('Foo-BAR', 'baz-qux')).toBe('Baz-QUX');
		expect(preserving('foo_Bar', 'BAZ_QUX')).toBe('baz_QUX');
		expect(preserving('Foo-a_b', 'bar-c_d')).toBe('Bar-c_d');
	});

	it('works the text out from the lines around a match its expression cannot read alone', () => {
		expect(replaced(REGEX, 'a(?=b)', '$0c', 'a', 'xab\n')).toBe('ac');
		expect(replaced({ ...REGEX, multiline: true }, 'a\\nb', '[$0]', 'a\r\nb')).toBe('[a\nb]');
		expect(replaced(REGEX, 'a(?=b)', '$0c', 'a', 'a')).toBe('$&c');
	});
});
