import { languageIdForPath } from '../code-editor-languages';
import type { CodeEditorLanguage, CodeEditorLanguageMode } from './code-editor-text-handle';
import type { editor, languages } from './monaco-entry';

type DeclaredLanguages = readonly languages.ILanguageExtensionPoint[];

/** What Change Language Mode needs of Monaco, from what `loadCodeEditor` resolves to. */
export interface TextEditorLanguagesRuntime {
	readonly editor: Pick<typeof editor, 'setModelLanguage'>;
	readonly languages: Pick<typeof languages, 'getLanguages'>;
}

/**
 * The name VS Code's language registry gives the language `id`: the first alias of its last
 * declaration with aliases, else its identity, or null where an empty alias list keeps it unnamed.
 */
function languageNameOf(declared: DeclaredLanguages, id: string): string | null {
	let name: string | null = null;
	for (const language of declared) {
		if (language.id !== id) continue;
		if (language.aliases === undefined) {
			name ??= id;
		} else if (language.aliases.length > 0) {
			const [first] = language.aliases;
			name = first === undefined || first === '' ? id : first;
		}
	}
	return name;
}

/** The name the status bar shows for the language `id`, which falls back to the identity. */
export function languageName(declared: DeclaredLanguages, id: string): string {
	return languageNameOf(declared, id) ?? id;
}

/** The name of a file that `language` claims, or empty where it claims none by its name. */
function claimedFileName({
	extensions: [extension] = [],
	filenamePatterns: [pattern] = [],
	filenames: [filename] = [],
}: languages.ILanguageExtensionPoint): string {
	return extension === undefined ? (filename ?? pattern ?? '') : `file${extension}`;
}

/**
 * Every named language, sorted by name as VS Code's registry sorts them, ignoring the case of ASCII
 * letters, with a file's name from the first of its declarations that has one.
 */
function namedLanguages(declared: DeclaredLanguages): readonly CodeEditorLanguage[] {
	const fileNames = new Map<string, string>();
	for (const language of declared) {
		const known = fileNames.get(language.id) ?? '';
		fileNames.set(language.id, known === '' ? claimedFileName(language) : known);
	}
	const named: CodeEditorLanguage[] = [];
	for (const [id, fileName] of fileNames) {
		const name = languageNameOf(declared, id);
		if (name !== null) named.push({ fileName, id, name });
	}
	return named.sort((left, right) => {
		const a = left.name.toUpperCase();
		const b = right.name.toUpperCase();
		if (a === b) return 0;
		return a < b ? -1 : 1;
	});
}

/** Change Language Mode on the model `instance` shows now, or null while it shows none. */
export function changeLanguageMode(
	instance: editor.IStandaloneCodeEditor,
	runtime: TextEditorLanguagesRuntime,
): CodeEditorLanguageMode | null {
	const model = instance.getModel();
	if (model === null) return null;
	const declared = runtime.languages.getLanguages();
	const set = (languageId: string): void => {
		if (!model.isDisposed()) runtime.editor.setModelLanguage(model, languageId);
	};
	return {
		detect: (path) => {
			if (model.isDisposed()) return;
			set(languageIdForPath(runtime.languages.getLanguages(), path, model.getLineContent(1)));
		},
		detectable: model.getValueLength() > 0,
		languageId: model.getLanguageId(),
		languages: namedLanguages(declared),
		set,
	};
}
