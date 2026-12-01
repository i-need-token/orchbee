import type { CodeEditorOverlayHold } from '../../code-editor';

/** A tab's text document, which saves its file. */
export type FileTabTextDocument = Extract<
	CodeEditorOverlayHold,
	{ readonly kind: 'text' }
>['document'];
