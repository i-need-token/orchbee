import { escapeRegExp } from './escapeRegExp';
import type { TextSearchInput } from './text-search-query';

/**
 * What Find in Files fills the search box from: the active editor's find box with its options, the
 * editor's selected text, or a terminal's, as VS Code's Find in Files and its terminal's Search
 * Workspace fill it.
 */
export type TextSearchSeed =
	| {
			readonly caseSensitive: boolean;
			readonly kind: 'find';
			readonly regex: boolean;
			readonly text: string;
			readonly wholeWord: boolean;
	  }
	| { readonly kind: 'selection' | 'terminal'; readonly text: string };

/**
 * The boxes once `seed` fills the search box, as VS Code's do: the find box's text comes with its
 * options, an editor's selected text is escaped while Use Regular Expression is on, and a terminal's
 * is the query as it stands.
 */
export function seedTextSearchInput(input: TextSearchInput, seed: TextSearchSeed): TextSearchInput {
	switch (seed.kind) {
		case 'find':
			return {
				...input,
				caseSensitive: seed.caseSensitive,
				pattern: seed.text,
				regex: seed.regex,
				wholeWord: seed.wholeWord,
			};
		case 'selection':
			return { ...input, pattern: input.regex ? escapeRegExp(seed.text) : seed.text };
		case 'terminal':
			return { ...input, pattern: seed.text };
	}
}
