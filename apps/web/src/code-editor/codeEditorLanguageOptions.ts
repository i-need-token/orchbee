import { GIT_COMMIT_LANGUAGE_ID } from './git-commit-language';
import type { editor } from './monaco-entry';
import { SEARCH_RESULT_LANGUAGE_ID } from './search-result-language';

const MARKDOWN = 'markdown';
const PLAIN_TEXT = 'plaintext';

/** Where VS Code rules a commit message: the ends of its subject and of its other lines. */
const COMMIT_MESSAGE_RULERS: number[] = [50, 72];
const NO_RULERS: number[] = [];

type LanguageOptions = Required<
	Pick<editor.IEditorOptions, 'lineNumbers' | 'rulers' | 'unicodeHighlight' | 'wordWrap'>
>;

/** How VS Code's built-in defaults for a language have an editor show its text. */
export function codeEditorLanguageOptions(languageId: string): LanguageOptions {
	// Text in any writing system has characters that look like others.
	const highlight = languageId !== MARKDOWN && languageId !== PLAIN_TEXT;
	return {
		lineNumbers: languageId === SEARCH_RESULT_LANGUAGE_ID ? 'off' : 'on',
		rulers: languageId === GIT_COMMIT_LANGUAGE_ID ? COMMIT_MESSAGE_RULERS : NO_RULERS,
		unicodeHighlight: { ambiguousCharacters: highlight, invisibleCharacters: highlight },
		wordWrap: languageId === MARKDOWN ? 'on' : 'off',
	};
}
