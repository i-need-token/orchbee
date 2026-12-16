import type { CodeEditorLineChanges } from './code-editor-line-changes';
import type { CodeEditorMergeConflicts } from './code-editor-merge-conflicts';
import type { CodeEditorQuickDiff } from './code-editor-quick-diff';
import type { CodeEditorSearchResults } from './code-editor-search-results';

/** A range of a text, by 1-based lines and columns. */
export interface CodeEditorTextRange {
	readonly endColumn: number;
	readonly endLineNumber: number;
	readonly startColumn: number;
	readonly startLineNumber: number;
}

/**
 * Ranges, by 1-based lines and columns, for a text editor to select once it shows its model, a cursor
 * at each with the first one's the primary. The first shows in the middle, as VS Code's `selection`
 * editor option has it, or only while the view does not show it, as VS Code's Go Back has it, or the
 * view stays where it is, as VS Code's `setSelections` leaves it.
 */
export interface CodeEditorTextReveal {
	/** At least one. */
	readonly ranges: readonly CodeEditorTextRange[];
	/** Tells one ask from the next, which the editor reports back once it took it. */
	readonly serial: number;
	/**
	 * Whether the first range shows in the middle: `center-outside` only while the view does not show
	 * it, and `keep` never.
	 */
	readonly view: 'center' | 'center-outside' | 'keep';
}

/**
 * Why an editor's selection may have moved, as VS Code's editor history tells its changes apart: an
 * edit, a command that goes to a place such as Go to Line, or anything else.
 */
export type CodeEditorSelectionChange = 'edit' | 'navigation' | 'other';

/** One of the editor's own actions, by Monaco's identity, as a command palette lists it. */
export interface CodeEditorActionEntry {
	/** The action's English name, which a search in any language matches as well. */
	readonly alias: string;
	/** Monaco's identity for the action, which is VS Code's command identity. */
	readonly id: string;
	/** The action's name in the editor's language. */
	readonly label: string;
}

/**
 * What VS Code's status bar shows of a text editor's model: where the cursor stands, what the
 * selections cover, the indentation, the line ending and the language.
 */
export interface CodeEditorTextStatus {
	/** The characters the selections cover together. */
	readonly charactersSelected: number;
	/** The cursor's column as the status bar counts it: a tab reaches the next tab stop. */
	readonly column: number;
	/** Whether the mouse and Shift with an arrow select columns, VS Code's Column Selection Mode. */
	readonly columnSelection: boolean;
	readonly indentSize: number;
	readonly insertSpaces: boolean;
	/** The language's identity. */
	readonly languageId: string;
	/** The language's name, as Change Language Mode lists it. */
	readonly languageName: string;
	/** The cursor's line. */
	readonly line: number;
	/**
	 * The model's line ending, which Enter inserts. Text without a line break takes the platform's,
	 * as VS Code's does by default.
	 */
	readonly lineEnding: 'crlf' | 'lf';
	/**
	 * Whether Monaco wraps lines that are mostly longer than 10,000 characters for a screen reader;
	 * null for a text of other lines.
	 */
	readonly longLines: 'unwrapped' | 'wrapped' | null;
	/** How many selections the editor holds; a bare cursor counts as one. */
	readonly selections: number;
	/** Whether Tab moves the focus rather than indenting, VS Code's Tab Moves Focus. */
	readonly tabMovesFocus: boolean;
	readonly tabSize: number;
	/** Whether lines wrap. */
	readonly wraps: boolean;
}

/**
 * What a value typed into Go to Line names, by VS Code's reading: a line, counted from the end when
 * negative, that `,`, `:` or `#` and a column may follow, or `:` and a character position. A line or
 * a column past the model's stands for its last. A column counts as VS Code's Go to Line counts it,
 * where a tab reaches the next tab stop and a wide character takes two. `line` names a line without
 * a column, which Enter goes to the start of.
 */
export type CodeEditorGoToLineTarget =
	| { readonly characters: number; readonly kind: 'offset-prompt' }
	| { readonly column: number; readonly kind: 'position'; readonly line: number }
	| { readonly columns: number; readonly kind: 'column-prompt'; readonly line: number }
	| { readonly kind: 'line'; readonly line: number }
	| { readonly kind: 'line-prompt'; readonly lines: number };

/**
 * VS Code's Go to Line on the model an editor shows. While it runs, the place each value names shows
 * in the middle of the editor with its line highlighted. Accepting a value that names a place moves
 * the cursor there and gives the editor the keys; cancelling, or accepting a value that names none,
 * puts the view back. The first of the two ends it, and it does nothing once the editor shows another
 * model.
 */
export interface CodeEditorGoToLine {
	accept(value: string): void;
	cancel(): void;
	describe(value: string): CodeEditorGoToLineTarget;
	preview(value: string): void;
}

/** A language a model can take, as Change Language Mode lists it. */
export interface CodeEditorLanguage {
	/** The name of a file in it, whose icon is its own, or empty where no name selects it. */
	readonly fileName: string;
	readonly id: string;
	readonly name: string;
}

/**
 * VS Code's Change Language Mode on the model an editor shows, which every editor showing the model
 * follows. It does nothing once the model is gone.
 */
export interface CodeEditorLanguageMode {
	/** Whether the model has text, which VS Code offers Auto Detect for. */
	readonly detectable: boolean;
	/** The model's language now. */
	readonly languageId: string;
	/** Every language a model can take, by name. */
	readonly languages: readonly CodeEditorLanguage[];
	/** Auto Detect: gives the model the language the file at `path` opens in. */
	detect(path: string): void;
	set(languageId: string): void;
}

/**
 * The indentation of the model an editor shows, which VS Code's commands that ask for a tab size
 * change; its other indentation commands are the editor's own actions.
 */
export interface CodeEditorIndentation {
	/** VS Code's `editor.tabSize`, which text has unless its own lines suggest another. */
	readonly configuredTabSize: number;
	/** How wide the model shows a tab now. */
	readonly tabSize: number;
	/** Change Tab Display Size: shows each tab `size` columns wide. */
	displayTabs(size: number): void;
	/** Indent Using Spaces, or Using Tabs: each indent from now on is `size` columns of them. */
	indentUsing(kind: 'spaces' | 'tabs', size: number): void;
}

/**
 * What VS Code's Find in Files seeds its search from in an editor: the find box's text with its
 * options while the find box has the keys and its text is selected, else the selected text.
 */
export type CodeEditorSearchSeed =
	| {
			readonly caseSensitive: boolean;
			readonly kind: 'find';
			readonly regex: boolean;
			readonly text: string;
			readonly wholeWord: boolean;
	  }
	| { readonly kind: 'selection'; readonly text: string };

/**
 * What an editor's commands need of it, whether it shows one text, a diff, or a list of diffs: list and
 * run the editor's own actions, and give it the keys. It holds no Monaco object, so it crosses into
 * code that never loads Monaco.
 */
export interface CodeEditorCommands {
	/** Starts a change of the indentation of the model the editor shows; null while it shows none. */
	changeIndentation(): CodeEditorIndentation | null;
	/** Whether `node` lies in the editor, its widgets included. */
	contains(node: Node): boolean;
	/** Gives the editor the keys. */
	focus(): void;
	/** Whether the editor's text has the keys, rather than one of its widgets such as its find box. */
	hasTextFocus(): boolean;
	/**
	 * Runs the editor's command `id`, as its key would: one of its actions, or a command such as
	 * `editor.action.clipboardCopyAction` that acts on the editor with the keys. Nothing happens where
	 * the editor does not offer it now.
	 */
	run(id: string): void;
	/**
	 * What Find in Files searches for from this editor, by VS Code's rule: the find box's text and
	 * options while the find box has the keys with its text selected, or the selection's text, its
	 * lines joined by a line feed. Null when neither gives any, which an empty selection does not.
	 */
	searchSeed(): CodeEditorSearchSeed | null;
	/**
	 * The actions the editor offers now, which a command palette lists, as Monaco's
	 * `getSupportedActions` reads them. Some offer themselves only while the editor has the keys, or
	 * only in some states, so the list holds as it is read.
	 */
	supportedActions(): readonly CodeEditorActionEntry[];
	/**
	 * Whether the editor offers the action `id` now. Some offer themselves only while the editor has
	 * the keys, so the answer holds as it is read.
	 */
	supports(id: string): boolean;
	/** VS Code's Toggle Word Wrap, which every editor of the same model follows. */
	toggleWordWrap(): void;
	/** Whether the editor takes edits, which is when VS Code shows Cut and Paste. */
	writable(): boolean;
}

/**
 * What a text view's owner may do with its editor while the editor exists: run its commands, read and
 * run what VS Code's status bar shows for it, show a widget over it, and act on its Quick Diff and its
 * text's conflicts. The editor's commands act on the peek's sides in its place while they have the
 * keys.
 */
export interface CodeEditorTextHandle extends CodeEditorCommands {
	/** Starts Change Language Mode on the model the editor shows; null while it shows none. */
	changeLanguageMode(): CodeEditorLanguageMode | null;
	/**
	 * Ends every line of the model the editor shows in `lineEnding`, as one step of the undo stack;
	 * an editor that takes no edits changes nothing.
	 */
	changeLineEnding(lineEnding: 'crlf' | 'lf'): void;
	/** Starts Go to Line on the model the editor shows; null while it shows none. */
	goToLine(): CodeEditorGoToLine | null;
	/** How the text differs from its file's versions, a diff's right side's; null on a left side. */
	readonly lineChanges: CodeEditorLineChanges | null;
	/** The conflicts in the editor's text; null for a diff's, which marks none. */
	readonly mergeConflicts: CodeEditorMergeConflicts | null;
	/** The editor's Quick Diff; null for a diff's, which shows its changes itself. */
	readonly quickDiff: CodeEditorQuickDiff | null;
	/** The primary selection, in a diff its right side's; null while the editor shows no model. */
	selection(): CodeEditorTextRange | null;
	/** A search editor's results in the editor's text; null for a diff's, which shows none. */
	readonly searchResults: CodeEditorSearchResults | null;
	/**
	 * Shows `node` at the editor's bottom right, clear of its scrollbars and minimap, while the editor
	 * shows a model, until the function returned runs.
	 */
	showInCorner(node: HTMLElement): () => void;
	/**
	 * Shows `node` where the text starts while the editor shows empty plain text that takes edits, in
	 * the editor's font, until the function returned runs.
	 */
	showInEmptyText(node: HTMLElement): () => void;
	/**
	 * What VS Code's status bar shows of the model the editor shows; null while it shows none. The
	 * same object returns until a part of it changes.
	 */
	status(): CodeEditorTextStatus | null;
	/**
	 * Calls `listener` as the primary cursor moves or the text is edited, and why, until the function
	 * returned runs.
	 */
	subscribeSelection(listener: (change: CodeEditorSelectionChange) => void): () => void;
	/** Calls `listener` whenever `status` may answer differently, until the function returned runs. */
	subscribeStatus(listener: () => void): () => void;
}
