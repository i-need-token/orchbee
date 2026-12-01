import type { languages } from 'monaco-editor/editor/editor.api';

import { BUILT_IN_LANGUAGES } from './built-in-languages';
import { fileGlobSource } from './fileGlobSource';
import { SEARCH_RESULT_LANGUAGE_ID } from './language-ids';

type DeclaredLanguages = readonly languages.ILanguageExtensionPoint[];
type Grammar = languages.IMonarchLanguage;

/**
 * The line that names a file: its path, whose name is the first group, with the last two endings of the
 * name and the last one as the other groups, as `.test.ts` and `.ts` are those of `a.test.ts`.
 */
const FILE_LINE = /^(?!\s)(?:.*[\\/])?([^\\/]*?((?:\.[^\\/.]*)?(\.[^\\/.]*))?):$/u;

/** How many groups of `FILE_LINE` a file name's ending can be. */
const ENDING_GROUPS = [2, 3];

/** The folders of a path, whose file a glob without a folder of its own is for. */
const ANY_FOLDER = String.raw`(?:.*[\\/])?`;

/** A file name's ending that starts at one of its dots, the last or the one before. */
const ENDING = /^(?:\.[^.]*)?\.[^.]*$/u;

/** What the grammar of results takes from the languages that color them. */
interface FileLines {
	/** The names and endings that languages claim, by the names the states' guards call them. */
	readonly lists: Record<string, string[]>;
	/** The state of a file's results by a guard over the line that names it, the first that holds. */
	readonly states: Record<string, languages.IMonarchLanguageAction>;
}

/** Adds the lines of the files that `declared` claims, after those of languages before them. */
function addFileLines({ lists, states }: FileLines, declared: DeclaredLanguages): void {
	const globs: { readonly glob: string; readonly id: string }[] = [];
	const names: { readonly guard: string; readonly id: string }[] = [];
	const endings: { readonly guard: string; readonly id: string }[] = [];
	for (const { extensions = [], filenamePatterns = [], filenames = [], id } of declared) {
		// A state carries an identity up to its first dot.
		if (id.includes('.') || id === SEARCH_RESULT_LANGUAGE_ID) continue;
		const list = String(Object.keys(lists).length);
		lists[`names${list}`] = filenames;
		lists[`endings${list}`] = extensions.filter((extension) => ENDING.test(extension));
		// The language declared last wins.
		names.unshift({ guard: `$1@names${list}`, id });
		endings.unshift({ guard: `@endings${list}`, id });
		globs.unshift(...filenamePatterns.map((glob) => ({ glob, id })));
	}
	globs.sort((left, right) => right.glob.length - left.glob.length);
	const claims = [
		...names,
		...globs.map(({ glob, id }) => ({
			guard: `$0~${glob.includes('/') ? '' : ANY_FOLDER}${fileGlobSource(glob)}:`,
			id,
		})),
		...ENDING_GROUPS.flatMap((group) =>
			endings.map(({ guard, id }) => ({ guard: `$${String(group)}${guard}`, id })),
		),
	];
	for (const { guard, id } of claims) {
		states[guard] = { switchTo: `@block.${id}`, token: 'string' };
	}
}

/**
 * A search editor's results as VS Code's grammar reads them: the search's own lines, of which a file
 * holds the query and its options at its head; the line that names each file; and under it each line
 * of the file after its number, in the language the file's name opens in. Each line takes the file's
 * colors by itself, where VS Code's grammar reads lines around a match together.
 */
export function searchResultGrammar(declared: DeclaredLanguages): Grammar {
	const files: FileLines = { lists: {}, states: {} };
	addFileLines(files, BUILT_IN_LANGUAGES);
	addFileLines(files, declared);
	return {
		...files.lists,
		defaultToken: '',
		ignoreCase: true,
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
			files: [
				[
					FILE_LINE,
					{ cases: { ...files.states, '@default': { switchTo: '@plain', token: 'string' } } },
				],
			],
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
