import type { TextSearchInput } from './text-search-query';

/** VS Code's `search.searchOnTypeDebouncePeriod`. */
export const TYPING_DELAY = 300;

/** The text VS Code's search box matches a regular expression against to tell how much it matches. */
const MATCHINESS_SAMPLE = [
	'',
	'~!@#$%^&*()_+',
	'`1234567890-=',
	'qwertyuiop[]\\',
	'QWERTYUIOP{}|',
	"asdfghjkl;'",
	'ASDFGHJKL:"',
	'zxcvbnm,./',
	'ZXCVBNM<>? ',
].join(`\n${'\t'.repeat(8)}`);

/**
 * VS Code's delay before a typed pattern searches, longer the more a regular expression would match;
 * null for one that cannot be read.
 */
export function typedPatternDelay(
	input: Pick<TextSearchInput, 'pattern' | 'regex'>,
): number | null {
	if (!input.regex) return TYPING_DELAY;
	let matches: number;
	try {
		matches = [...MATCHINESS_SAMPLE.matchAll(new RegExp(input.pattern, 'gu'))].length;
	} catch {
		return null;
	}
	if (matches < 50) return TYPING_DELAY;
	return TYPING_DELAY * (matches < 100 ? 5 : 10);
}
