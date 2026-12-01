/** A match in a search editor's results, as VS Code tells a screen reader of it. */
export interface CodeEditorSearchMatch {
	/** The line that names its file, without the colon after it. */
	readonly file: string;
	/** Its line of the results. */
	readonly line: string;
	readonly text: string;
}

/** A place in a text, by its 1-based line and column. */
export interface CodeEditorTextPlace {
	readonly column: number;
	readonly line: number;
}

/** A search editor's results in one text editor, as VS Code's search editor acts on them. */
export interface CodeEditorSearchResults {
	/**
	 * VS Code's Delete File Results: deletes the results of each file a selection lies in, as one step
	 * of the undo stack.
	 */
	deleteFileResults(): void;
	/**
	 * Moves the selection to the next match, or the previous one, past the last to the first, gives the
	 * editor the keys, and answers the match; null without any.
	 */
	goTo(direction: 'next' | 'previous'): CodeEditorSearchMatch | null;
	/** A line of the text; empty past its end. */
	line(line: number): string;
	/**
	 * Calls `listener` with where each double click landed, until the function returned runs. The word
	 * there stays selected unless the listener took the click.
	 */
	onDoubleClick(listener: (place: CodeEditorTextPlace) => boolean): () => void;
	/** Selects every match, and gives the editor the keys. */
	selectAll(): void;
	/** Puts the cursor at the text's start and scrolls there, as each new search does. */
	showStart(): void;
}
