import type { MergeConflictChoice } from './merge-conflicts';

/** A link above a conflict, as VS Code's merge conflict lenses. */
export type CodeEditorMergeConflictLens =
	| 'acceptBoth'
	| 'acceptCurrent'
	| 'acceptIncoming'
	| 'compare';

/**
 * The conflicts a merge left in a text editor's text, as VS Code's merge conflict commands act on
 * them: on the conflict that starts on `line` where one is given, else on the one at the cursor.
 */
export interface CodeEditorMergeConflicts {
	/** Puts the choice in the conflict's place; `outside` where there is none. */
	accept(choice: MergeConflictChoice, line?: number): 'accepted' | 'outside';
	/** Puts the choice in every conflict's place, as one step of the editor's undo stack. */
	acceptAll(choice: MergeConflictChoice): void;
	/** Accepts the side the cursor is in, or says which other part of a conflict it is in. */
	acceptSelection(): 'accepted' | 'ancestors' | 'outside' | 'splitter';
	/** The conflict's line in the incoming side of Compare Changes; null where there is none. */
	comparedLine(line?: number): number | null;
	/** Whether the text has conflicts. */
	readonly exist: () => boolean;
	/** Moves the cursor to the next or the previous conflict; `only` from the only one. */
	goTo(direction: 'next' | 'previous'): 'moved' | 'none' | 'only';
	/** Calls `listener` whenever `exist` may answer differently, until the returned function runs. */
	readonly subscribe: (listener: () => void) => () => void;
}
