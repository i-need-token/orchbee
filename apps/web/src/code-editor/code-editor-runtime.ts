/**
 * What `loadCodeEditor` resolves to: Monaco as `monaco-entry.ts` composes it, with the JSON
 * languages, the commit message's, the log's, the makefile's, VS Code's first lines and the search
 * results' declared, the editor theme following the document's and the editor zoom the page's from
 * the first load on, what find widgets held and links to files going to the page's, and the documents
 * and views that show files in it, which load with the editor rather than in the main bundle. Kept
 * apart from `monaco-entry.ts` so the modules it composes can take Monaco's types from there without
 * an import cycle.
 */
import { codeEditorFileLinks, followCodeEditorFileLinks } from './code-editor-file-links';
import { codeEditorFindHistory } from './code-editor-find-history';
import { codeEditorFontZoom } from './code-editor-font-zoom';
import { followCodeEditorFindHistory } from './followCodeEditorFindHistory';
import { followCodeEditorFontZoom } from './followCodeEditorFontZoom';
import { followCodeEditorTheme } from './followCodeEditorTheme';
import { registerGitCommitLanguage } from './git-commit-language';
import { editor, languages, Uri } from './monaco-entry';
import { registerFirstLines } from './registerFirstLines';
import { registerJsonLanguages } from './registerJsonLanguages';
import { registerLogLanguage } from './registerLogLanguage';
import { registerMakefileLanguage } from './registerMakefileLanguage';
import { registerSearchResultLanguage } from './search-result-language';

// Monaco takes the page's storage only before its other calls.
followCodeEditorFindHistory(codeEditorFindHistory, { editor });
registerGitCommitLanguage(languages);
registerJsonLanguages(languages);
registerLogLanguage(languages);
registerMakefileLanguage(languages);
registerFirstLines(languages);
registerSearchResultLanguage(languages);
followCodeEditorTheme(window, { editor });
followCodeEditorFontZoom(codeEditorFontZoom, { editor });
followCodeEditorFileLinks(codeEditorFileLinks, { editor });

export { editor, languages, Uri };
export { CodeEditorTextDocument } from './CodeEditorTextDocument';
export { CodeEditorViewStates } from './CodeEditorViewStates';
export { createCodeEditorFileDocuments } from './createCodeEditorFileDocuments';
export { ImagePreviewDocument } from './ImagePreviewDocument';
export { CodeEditorDiffView } from './components/code-editor-diff-view/CodeEditorDiffView';
export { CodeEditorDocumentPlaceholder } from './components/code-editor-document-placeholder/CodeEditorDocumentPlaceholder';
export { CodeEditorMultiDiffView } from './components/code-editor-multi-diff-view/CodeEditorMultiDiffView';
export { CodeEditorOutputView } from './components/code-editor-output-view/CodeEditorOutputView';
export { CodeEditorTextView } from './components/code-editor-text-view/CodeEditorTextView';
export { ImagePreview } from './components/image-preview/ImagePreview';
export { imagePreviewMimeType } from './imagePreviewMimeType';
export { languageIdForPath } from './languageIdForPath';
export { tokenizeCode } from './tokenizeCode';
export { topLineOfViewState, viewStateAtLine } from './view-state-lines';
