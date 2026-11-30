export { CODE_EDITOR_ACTION_IDS, codeEditorCommandActionId } from './code-editor-actions';
export type {
	CodeEditorDiffHandle,
	CodeEditorRangeEdit,
	CodeEditorRangeEdits,
} from './code-editor-diff-handle';
export type {
	CodeEditorMultiDiffAction,
	CodeEditorMultiDiffHandle,
} from './code-editor-multi-diff-handle';
export type {
	CodeEditorActionEntry,
	CodeEditorGoToLineTarget,
	CodeEditorIndentation,
	CodeEditorLanguageMode,
	CodeEditorSearchSeed,
	CodeEditorTextHandle,
	CodeEditorTextStatus,
} from './code-editor-text-handle';
export { codeEditorFontZoom } from './code-editor-font-zoom';
export {
	CodeEditorHeldTextSchema,
	CodeEditorHeldViewStateSchema,
	type CodeEditorHeldText,
} from './code-editor-held-text';
export type { CodeEditorSaveOptions, CodeEditorSaveOutcome } from './CodeEditorTextDocument';
export type {
	CodeEditorOverlayDocuments,
	CodeEditorOverlayHold,
} from './createCodeEditorFileDocuments';
export { loadCodeEditor } from './loadCodeEditor';
export type { ImagePreviewHandle } from './image-preview-handle';
export { prefetchCodeEditor } from './prefetchCodeEditor';
