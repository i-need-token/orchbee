export { CODE_EDITOR_ACTION_IDS, codeEditorCommandActionId } from './code-editor-actions';
export type { CodeEditorDiffHandle } from './code-editor-diff-handle';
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
export type {
	CodeEditorMergeConflictLens,
	CodeEditorMergeConflicts,
} from './code-editor-merge-conflicts';
export type { CodeEditorQuickDiff, CodeEditorQuickDiffKind } from './code-editor-quick-diff';
export type { CodeEditorRangeEdit, CodeEditorRangeEdits } from './code-editor-range-edits';
export type { CodeEditorSaveOptions, CodeEditorSaveOutcome } from './CodeEditorTextDocument';
export type {
	CodeEditorOverlayDocuments,
	CodeEditorOverlayHold,
} from './createCodeEditorFileDocuments';
export { loadCodeEditor } from './loadCodeEditor';
export type { ImagePreviewHandle } from './image-preview-handle';
export { prefetchCodeEditor } from './prefetchCodeEditor';
export type { CodeEditorCodeLines } from './tokenizeCode';
