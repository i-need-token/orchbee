import type { languages } from './monaco-entry';

type LanguageRegistration = Pick<
	typeof languages,
	'getLanguages' | 'register' | 'setMonarchTokensProvider'
>;

/** VS Code's language for a search editor's results. */
export const SEARCH_RESULT_LANGUAGE_ID = 'search-result';

type Rule = languages.IMonarchLanguageRule;

/** A name as a regular expression that matches it alone. */
function literal(name: string): string {
	return name.replaceAll(/[$()*+./?[\\\]^{|}]/gu, String.raw`\$&`);
}

/**
 * The line that names a file and starts its results, by the language the file's name opens in, whose
 * colors its results' lines then take.
 */
function fileRules(target: LanguageRegistration): Rule[] {
	return target.getLanguages().flatMap(({ extensions = [], filenames = [], id }): Rule[] => {
		const names = [
			...extensions.map((extension) => `.*${literal(extension)}`),
			...filenames.map((name) => String.raw`(?:.*[\\/])?${literal(name)}`),
		];
		// A language's state carries its identity after a dot, which an identity with one would cut.
		if (names.length === 0 || id.includes('.')) return [];
		const line = new RegExp(String.raw`^(?!\s)(?:${names.join('|')}):$`, 'u');
		return [[line, { switchTo: `@block.${id}`, token: 'string' }]];
	});
}

/**
 * The results as VS Code's grammar reads them: the search's own lines, of which a file holds the query
 * and its options at its head; the line that names each file; and under it each line of the file after
 * its number, in the file's language. Each line takes the file's colors by itself, where VS Code's
 * grammar reads lines around a match together.
 */
function searchResultTokens(target: LanguageRegistration): languages.IMonarchLanguage {
	return {
		start: 'root',
		tokenizer: {
			block: [
				[/^ {2,}\d+(?::| )$/u, 'number.prefix'],
				[/^ {2,}\d+(?::| )(?=.)/u, { next: '@code', nextEmbedded: '$S2', token: 'number.prefix' }],
				{ include: '@files' },
				[/.+/u, ''],
			],
			code: [[/$/u, { next: '@pop', nextEmbedded: '@pop', token: '' }]],
			contextLines: [{ include: '@headerEnd' }, [/\d/u, 'number'], [/[^\d]/u, 'invalid']],
			files: [...fileRules(target), [/^(?!\s).*:$/u, { switchTo: '@plain', token: 'string' }]],
			flags: [
				{ include: '@headerEnd' },
				[/RegExp|CaseSensitive|IgnoreExcludeSettings|WordMatch/u, 'keyword'],
				[/./u, ''],
			],
			header: [
				[/^(# Query)(: )/u, ['attribute.name', { next: '@query', token: '' }]],
				[/^(# Flags)(: )/u, ['attribute.name', { next: '@flags', token: '' }]],
				[/^(# ContextLines)(: )/u, ['attribute.name', { next: '@contextLines', token: '' }]],
				[/^(# (?:Including|Excluding))(: )(.*)$/u, ['attribute.name', '', 'attribute.value']],
			],
			// A header's line ends where the next line starts.
			headerEnd: [[/^/u, { next: '@pop', token: '' }]],
			plain: [
				[/^ {2,}\d+(?::| )/u, 'number.prefix'],
				{ include: '@files' },
				[/⟪ \d+ characters skipped ⟫/u, 'comment'],
				[/[^⟪]+|⟪/u, ''],
			],
			query: [
				{ include: '@headerEnd' },
				[/\\[\\n]/u, 'string.escape'],
				[/\\(?:.|$)/u, 'invalid'],
				[/[^\\]+/u, 'attribute.value'],
			],
			root: [{ include: '@header' }, { include: '@plain' }],
		},
		tokenPostfix: '.search-result',
		unicode: true,
	};
}

/**
 * Declares VS Code's language for a search editor's results, with the `.code-search` files it saves.
 * A file's results take the colors of the languages declared before it.
 */
export function registerSearchResultLanguage(target: LanguageRegistration): void {
	const tokens = searchResultTokens(target);
	target.register({
		aliases: ['Search Result'],
		extensions: ['.code-search'],
		id: SEARCH_RESULT_LANGUAGE_ID,
	});
	target.setMonarchTokensProvider(SEARCH_RESULT_LANGUAGE_ID, tokens);
}
