import type { ProductIconName } from '@orchbee/ui/components';

import type { CodeEditorDiffLayout } from './code-editor-diff-options';
import type { CodeEditorCommands, CodeEditorTextHandle } from './code-editor-text-handle';

/** A button at the end of each file's header, as VS Code's multi-diff shows its resource actions. */
export interface CodeEditorMultiDiffAction {
	readonly icon: ProductIconName;
	/** VS Code's command the button stands for, which tells it apart among the buttons. */
	readonly id: string;
	readonly label: string;
	/** Runs on the file listed under `key`, whose diff last selected `selection`, if it showed one. */
	readonly run: (key: string, selection: CodeEditorSelection | null) => void;
}

/** A selection of a diff's modified side by its 1-based lines and columns. */
export interface CodeEditorSelection {
	readonly endColumn: number;
	readonly endLineNumber: number;
	readonly startColumn: number;
	readonly startLineNumber: number;
}

/**
 * What a multi-diff's owner does with the list: VS Code's Collapse All Diffs and Expand All Diffs,
 * whose title action shows Expand All while every file is collapsed, going from change to change,
 * and what a list of the files shows and opens. The layout is the active file's, VS Code's active
 * item; with none in sight, a file is as wide as its sides need.
 */
export interface CodeEditorMultiDiffHandle extends CodeEditorDiffLayout {
	/** The active file, whether an editor shows it or not; null without one. */
	activeKey(): string | null;
	/** Whether every file is collapsed; with no files, as in VS Code, they all count as collapsed. */
	allCollapsed(): boolean;
	collapseAll(): void;
	/**
	 * The list as one editor, whose commands act on the active file, VS Code's active control: on its
	 * side with the keys, or the one that had them last, at first the right. Nothing happens while no
	 * editor shows the file.
	 */
	readonly commands: CodeEditorCommands;
	/**
	 * The file a list of the files selects: the active one while it is in sight, else the one at the
	 * top of the view; null without files.
	 */
	currentKey(): string | null;
	expandAll(): void;
	/**
	 * Gives the keys to the file VS Code's multi-diff would: the one last revealed or focused while it
	 * is in sight, else the one at the top of the view. Its diff's right side takes them, or its header
	 * while it shows no diff.
	 */
	focus(): void;
	/** Whether that file can take the keys yet, as it cannot while it loads. */
	focusable(): boolean;
	/**
	 * VS Code's Go to Next Change and Go to Previous Change: the active file's next one, else the
	 * first or last of the next or previous file, around the list's end. It takes the keys there.
	 */
	goToChange(direction: 'next' | 'previous'): void;
	/**
	 * The active file's right side, which VS Code's status bar shows; null while no editor shows the
	 * file. The same object returns while the same editor shows it.
	 */
	modified(): CodeEditorTextHandle | null;
	/**
	 * Opens the file listed under `key` as a list of the files does: scrolls it to the top, and, for
	 * one that takes the keys, expands it first.
	 */
	open(key: string, options: { readonly focus: boolean }): void;
	/** Scrolls the file listed under `key` to the top, as VS Code reveals a multi-diff's resource. */
	reveal(key: string): void;
	/** Calls back after any change to the list, such as one to `allCollapsed` or `modified`. */
	subscribe(listener: () => void): () => void;
}
