/**
 * What `loadCodeEditor` resolves to: Monaco as `monaco-entry.ts` composes it, with VS Code's
 * languages declared, the editor theme following the document's and the editor zoom the page's from
 * the first load on, what find widgets held and links to files going to the page's, and the documents
 * and views that show files in it, which load with the editor rather than in the main bundle. Kept
 * apart from `monaco-entry.ts` so the modules it composes can take Monaco's types from there without
 * an import cycle.
 */
import { registerCodeEditorLanguages } from '../code-editor-languages';
import { codeEditorFileLinks, followCodeEditorFileLinks } from './code-editor-file-links';
import { codeEditorFindHistory } from './code-editor-find-history';
import { codeEditorFontZoom } from './code-editor-font-zoom';
import { codeEditorTokenization } from './code-editor-tokenization';
import { followCodeEditorFindHistory } from './followCodeEditorFindHistory';
import { followCodeEditorFonts } from './followCodeEditorFonts';
import { followCodeEditorFontZoom } from './followCodeEditorFontZoom';
import { followCodeEditorTheme } from './followCodeEditorTheme';
import { followCodeEditorTokenizers } from './followCodeEditorTokenizers';
import { editor, languages, Uri } from './monaco-entry';
import { registerJsonFormatting } from './registerJsonFormatting';

// Monaco reads what is declared once its services start, and takes the page's storage only then.
registerCodeEditorLanguages({ editor, languages });
registerJsonFormatting(languages);
followCodeEditorFindHistory(codeEditorFindHistory, { editor });
followCodeEditorTheme(window, { editor }, codeEditorTokenization);
followCodeEditorTokenizers(codeEditorTokenization, { editor, languages });
followCodeEditorFontZoom(codeEditorFontZoom, { editor });
followCodeEditorFonts(document.fonts, { editor });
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
export { MediaPreviewPlaceholder } from './components/media-preview-placeholder/MediaPreviewPlaceholder';
export { imagePreviewMimeType } from './imagePreviewMimeType';
export { tokenizeCode } from './tokenizeCode';
export { topLineOfViewState, viewStateAtLine } from './view-state-lines';
export { languageIdForPath } from '../code-editor-languages';
