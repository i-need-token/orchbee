/**
 * What a multi-diff's owner does with the list: VS Code's Collapse All Diffs and Expand All Diffs,
 * whose title action shows Expand All while every file is collapsed, and revealing a file.
 */
export interface CodeEditorMultiDiffHandle {
	/** Whether every file is collapsed; with no files, as in VS Code, they all count as collapsed. */
	allCollapsed(): boolean;
	collapseAll(): void;
	expandAll(): void;
	/**
	 * Gives the keys to the file VS Code's multi-diff would: the one last revealed or focused while it
	 * is in sight, else the one at the top of the view. Its diff's right side takes them, or its header
	 * while it shows no diff.
	 */
	focus(): void;
	/** Whether that file can take the keys yet, as it cannot while it loads. */
	focusable(): boolean;
	/** Scrolls the file listed under `key` to the top, as VS Code reveals a multi-diff's resource. */
	reveal(key: string): void;
	/** Calls back after any change to the list, such as one to `allCollapsed`. */
	subscribe(listener: () => void): () => void;
}
