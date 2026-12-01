import { codeLanguageId } from '../code-editor-languages';
import type { editor, languages, Token } from './monaco-entry';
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

/**
 * Tokenizes code as its language does once the language's grammar has loaded, and those of the
 * languages that the grammar finds in the code.
 */
async function tokenize(
	code: string,
	language: string,
	runtime: TokenizeCodeRuntime,
): Promise<readonly (readonly Token[])[]> {
	const loaded = new Set<string>();
	let lines: readonly (readonly Token[])[] = [];
	for (let missing = [language]; missing.length > 0;) {
		// Tokenizing takes no language whose grammar has not loaded, which coloring waits for.
		await Promise.all(missing.map((id) => runtime.editor.colorize('', id, {})));
		for (const id of missing) loaded.add(id);
		lines = runtime.editor.tokenize(code, language);
		const found = new Set(lines.flatMap((tokens) => tokens.map((token) => token.language)));
		missing = [...found].filter((id) => !loaded.has(id));
	}
	return lines;
}

/**
 * Splits code into runs by the roles its tokens have in the language `name` names, as an editor
 * colors them, or null where no language has that name.
 */
export async function tokenizeCode(
	code: string,
	name: string,
	runtime: TokenizeCodeRuntime,
): Promise<CodeEditorCodeLines | null> {
	const language = codeLanguageId(runtime.languages.getLanguages(), name);
	if (language === null) return null;
	const lines = code.split(/\r\n|\r|\n/u);
	const tokenized = await tokenize(code, language, runtime);
	return tokenized.map((tokens, index) => {
		const line = lines[index] ?? '';
		return tokens.map(({ offset, type }, token) => ({
			role: syntaxRole(type),
			text: line.slice(offset, tokens[token + 1]?.offset),
		}));
	});
}
