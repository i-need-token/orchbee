import type { CodeEditorRangeEdits } from './code-editor-range-edits';

/**
 * Which version of its file an editor's text is compared with, by VS Code's names: the index's, its
 * primary Quick Diff, or the last commit's, its secondary one.
 */
export type CodeEditorQuickDiffKind = 'primary' | 'secondary';

/** VS Code's Quick Diff peek as its owner fills its title bar. */
export interface CodeEditorQuickDiffPeek {
	/** How many changes the shown one's version has. */
	readonly count: number;
	/** The shown change's version. */
	readonly kind: CodeEditorQuickDiffKind;
	/** The versions with a change at these lines, which the peek switches between. */
	readonly kinds: readonly CodeEditorQuickDiffKind[];
	/** Where the shown change stands among its version's, from 1. */
	readonly position: number;
	/** The peek's title bar, which shows as long as the peek does. */
	readonly title: HTMLElement;
}

/** The change a peek shows against the index, as VS Code's Git stages or reverts it. */
export interface CodeEditorPeekedChange {
	/** Puts the cursor below the line the change starts at and closes the peek. */
	leave(): void;
	/**
	 * Revert Change: undoes the change in the editor as one step of its undo stack. False where the
	 * editor takes no edits.
	 */
	revert(): boolean;
	/** Stage Change: the index's text with the change. */
	readonly staged: string;
}

/**
 * VS Code's Quick Diff in a text editor: how its file's text differs from its versions in Git,
 * which the gutter marks and a peek shows one change of. The peek and the cursor move among the
 * changes in their order, wrapping around.
 */
export interface CodeEditorQuickDiff {
	/**
	 * The change the peek shows, as Git acts on it, once the diff of the text as it stands has it;
	 * null without a peek at a change against the index.
	 */
	change(): Promise<CodeEditorPeekedChange | null>;
	closePeek(): void;
	/** Go to Next Change: moves the cursor to it. */
	goToNext(): void;
	/** Go to Previous Change: moves the cursor to it. */
	goToPrevious(): void;
	/** Whether the text has changes. */
	hasChanges(): boolean;
	/** The peek, while it shows; the same object until a part of it changes. */
	readonly peek: () => CodeEditorQuickDiffPeek | null;
	/** The changes against the index that the selections touch; null without such a version. */
	ranges(): CodeEditorRangeEdits | null;
	/** Show Next Change: peeks at it, from the cursor while no peek shows. */
	showNext(): void;
	/** Show Previous Change: peeks at it, from the cursor while no peek shows. */
	showPrevious(): void;
	/** Calls `listener` whenever the changes or the peek change, until the function returned runs. */
	readonly subscribe: (listener: () => void) => () => void;
	/** Switch Quick Diff Base: peeks at the closest change against a version. */
	switchTo(kind: CodeEditorQuickDiffKind): void;
	/** Moves the keys between the peek's text and the editor's. */
	togglePeekFocus(): void;
}
