import { languageIdForPath } from '../code-editor-languages';
import {
	CodeEditorFileDocuments,
	type CodeEditorFileHold,
	type CodeEditorFileSessionLease,
} from './CodeEditorFileDocuments';
import type { CodeEditorTextContent } from './CodeEditorTextDocument';
import { codeEditorTextEdit } from './codeEditorTextEdit';
import type { editor, languages, Uri } from './monaco-entry';
import {
	markedSearchMatches,
	markSearchMatches,
	type SearchMatchMarksRuntime,
} from './search-match-marks';
import {
	highlightSearchResults,
	type SearchResultHighlightsRuntime,
} from './highlightSearchResults';
import { suggestedFileName } from './suggestedFileName';

/** Monaco, from what `loadCodeEditor` resolves to. */
interface CodeEditorFileMonaco {
	readonly editor: Pick<typeof editor, 'createModel' | 'EndOfLineSequence' | 'getModel'> &
		SearchMatchMarksRuntime &
		SearchResultHighlightsRuntime;
	readonly languages: Pick<typeof languages, 'getLanguages'>;
	readonly Uri: Pick<typeof Uri, 'from'>;
}

/** The overlay's documents, whose text shows in Monaco's models. */
export type CodeEditorOverlayDocuments = CodeEditorFileDocuments<
	editor.ITextModel,
	editor.ICodeEditorViewState,
	editor.IDiffEditorViewState
>;

/** A tab's hold on one of the overlay's documents. */
export type CodeEditorOverlayHold = CodeEditorFileHold<
	editor.ITextModel,
	editor.ICodeEditorViewState
>;

/** The line break VS Code's built-in defaults for a language end its lines with on every machine. */
const LANGUAGE_LINE_BREAKS: ReadonlyMap<string, 'crlf' | 'lf'> = new Map([['shellscript', 'lf']]);

/** Every line break Monaco splits text at. */
const LINE_BREAK = /\r\n|\r|\n/u;

/**
 * Takes a reload's text into a model as VS Code's reload does: the line ending first, then one edit
 * of the lines that changed, the two together one step of the undo stack.
 */
function updateTextModel(
	monaco: CodeEditorFileMonaco,
	model: editor.ITextModel,
	content: CodeEditorTextContent,
): void {
	const { EndOfLineSequence } = monaco.editor;
	let lineEnding: editor.EndOfLineSequence | null = null;
	if (content.lineEnding === 'crlf') lineEnding = EndOfLineSequence.CRLF;
	else if (content.lineEnding === 'lf') lineEnding = EndOfLineSequence.LF;
	// Text without a line break keeps the model's line ending, as it would keep VS Code's.
	if (lineEnding === model.getEndOfLineSequence()) lineEnding = null;
	const edit = codeEditorTextEdit(model, content.text.split(LINE_BREAK));
	if (lineEnding === null && edit === null) return;
	model.pushStackElement();
	if (lineEnding !== null) model.pushEOL(lineEnding);
	if (edit !== null) model.pushEditOperations([], [edit], () => null);
	model.pushStackElement();
}

/** How many Workspaces' documents there have been, which tells one's files from another's. */
let documentsCreated = 0;

/** One Workspace's documents for the overlay's tabs, holding its session through `lease`. */
export function createCodeEditorFileDocuments(
	monaco: CodeEditorFileMonaco,
	lease: () => CodeEditorFileSessionLease,
): CodeEditorOverlayDocuments {
	documentsCreated += 1;
	const authority = String(documentsCreated);
	// Monaco keeps the undo stack of a model that it takes for a file's by its scheme, as VS Code does
	// for a closed file, and refuses a second model of the same name.
	const uriOf = (undoKey: string): Uri | undefined => {
		const uri = monaco.Uri.from({ authority, path: `/${undoKey}`, scheme: 'file' });
		return monaco.editor.getModel(uri) === null ? uri : undefined;
	};
	return new CodeEditorFileDocuments({
		lease,
		models: {
			create: (content, path, { held, machine }, undoKey) => {
				const { EndOfLineSequence } = monaco.editor;
				const model = monaco.editor.createModel(
					content.text,
					languageIdForPath(monaco.languages.getLanguages(), path, content.text),
					undoKey === undefined ? undefined : uriOf(undoKey),
				);
				const end = (lineBreak: 'crlf' | 'lf'): void =>
					model.setEOL(lineBreak === 'crlf' ? EndOfLineSequence.CRLF : EndOfLineSequence.LF);
				const lineBreakOf = (languageId: string): 'crlf' | 'lf' =>
					LANGUAGE_LINE_BREAKS.get(languageId) ?? machine;
				// Lines typed into text without a break end so, before any edit counts.
				if (content.lineEnding === 'none') end(held ?? lineBreakOf(model.getLanguageId()));
				model.onDidChangeLanguage(({ newLanguage, oldLanguage }) => {
					const lineBreak = lineBreakOf(newLanguage);
					if (model.getLineCount() === 1 && lineBreak !== lineBreakOf(oldLanguage)) end(lineBreak);
				});
				return model;
			},
			fileName: (model, name) =>
				suggestedFileName(monaco.languages.getLanguages(), model.getLanguageId(), name),
			highlight: (model, highlights) => highlightSearchResults(model, highlights, monaco.editor),
			mark: (model, ranges) => markSearchMatches(model, ranges, monaco.editor),
			marked: markedSearchMatches,
			update: (model, content) => updateTextModel(monaco, model, content),
		},
	});
}
