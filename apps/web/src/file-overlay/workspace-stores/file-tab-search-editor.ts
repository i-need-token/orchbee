import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import type { ReactNode } from 'react';

import type {
	CodeEditorTextCodec,
	CodeEditorTextHandle,
	CodeEditorTextRange,
} from '../../code-editor';
import type {
	FileTabSearch,
	FileTabSearchEditorInput,
	FileTabSearchFileInput,
} from '../file-tab-inputs';
import type { FileTabTextDocument } from './file-tab-text-document';

/** The text of a search editor's results, once its tab holds it. */
export interface FileTabSearchResults {
	readonly document: FileTabTextDocument;
	/** Marks ranges of the text as the search's matches, in place of those marked before. */
	mark(ranges: readonly CodeEditorTextRange[]): void;
	/** The ranges marked, where edits have moved them. */
	marked(): readonly CodeEditorTextRange[];
	/** Keeps what the editor searches for with its tab, unless a file keeps it. */
	searched(search: FileTabSearch): void;
}

/** What the overlay gives a search editor to show its search with. */
export interface FileTabSearchEditorProps {
	readonly actionRuntime: ActionRuntime;
	readonly actionScope: ActionScope;
	/** What shows its results, which stands below its search. */
	readonly children: ReactNode;
	readonly platform: KeyboardShortcutPlatform;
	/** The editor of its results; null until it shows. */
	readonly results: CodeEditorTextHandle | null;
	/** The keys bound to an Action now, absent while nothing binds it. */
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
}

/** One tab's search editor, as the Workbench makes it: the overlay shows its results below its search. */
export interface FileTabSearchEditor {
	/** Reads a file's text as its search and its results, and writes them as the file's text. */
	readonly codec: CodeEditorTextCodec;
	/** What Save As suggests to call its file. */
	readonly fileName: string;
	/** Takes the text of its results, in place of the one it had. */
	attach(results: FileTabSearchResults): void;
	dispose(): void;
	/** Gives its boxes the keys where they had them last; false leaves them to the results. */
	focus(): boolean;
	/** What shows its search, above its results. */
	render(props: FileTabSearchEditorProps): ReactNode;
}

/** Makes a tab's search editor, which starts from the search its tab keeps. */
export type FileTabSearchEditorFactory = (
	input: FileTabSearchEditorInput | FileTabSearchFileInput,
) => FileTabSearchEditor;
