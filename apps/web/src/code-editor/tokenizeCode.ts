import type { editor, languages } from './monaco-entry';
import { syntaxRole, type SyntaxRole } from './syntax-roles';

/** A run of a line of code, and the role it has in its language, or null for none. */
interface CodeEditorCodeRun {
	readonly role: SyntaxRole | null;
	readonly text: string;
}

/** Code's lines, without their breaks. */
export type CodeEditorCodeLines = readonly (readonly CodeEditorCodeRun[])[];

/** What tokenizing code needs of Monaco, from what `loadCodeEditor` resolves to. */
interface TokenizeCodeRuntime {
	readonly editor: Pick<typeof editor, 'colorize' | 'tokenize'>;
	readonly languages: Pick<typeof languages, 'getLanguages'>;
}

/** The language `name` names: its identity, else one of its names, else a file name ending of its. */
function languageNamed(runtime: TokenizeCodeRuntime, name: string): string | null {
	const lowered = name.toLowerCase();
	const declared = runtime.languages.getLanguages();
	const found =
		declared.find(({ id }) => id === lowered) ??
		declared.find(({ aliases }) => aliases?.some((alias) => alias.toLowerCase() === lowered)) ??
		declared.find(({ extensions }) => extensions?.includes(`.${lowered}`));
	return found?.id ?? null;
}

/**
 * Splits code into runs by the roles its tokens have in the language `name` names, as an editor
 * colors them, or null where no language has that name. The language's grammar loads first.
 */
export async function tokenizeCode(
	code: string,
	name: string,
	runtime: TokenizeCodeRuntime,
): Promise<CodeEditorCodeLines | null> {
	const language = languageNamed(runtime, name);
	if (language === null) return null;
	// Tokenizing takes a language whose grammar has loaded, which coloring waits for.
	await runtime.editor.colorize('', language, {});
	const lines = code.split(/\r\n|\r|\n/u);
	return runtime.editor.tokenize(code, language).map((tokens, index) => {
		const line = lines[index] ?? '';
		return tokens.map(({ offset, type }, token) => ({
			role: syntaxRole(type),
			text: line.slice(offset, tokens[token + 1]?.offset),
		}));
	});
}
