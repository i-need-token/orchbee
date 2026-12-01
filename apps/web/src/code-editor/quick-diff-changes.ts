import type { CodeEditorQuickDiffKind } from './code-editor-quick-diff';
import type { CodeEditorLineChange } from './line-change-edits';
import type { editor } from './monaco-entry';

/** The versions a text is compared with, in VS Code's order. */
export const QUICK_DIFF_KINDS: readonly CodeEditorQuickDiffKind[] = ['primary', 'secondary'];

/** The versions a text may be compared with. */
export type QuickDiffVersions = Readonly<Record<CodeEditorQuickDiffKind, editor.ITextModel | null>>;

/** What a text without versions is compared with. */
export const NO_QUICK_DIFF_VERSIONS: QuickDiffVersions = { primary: null, secondary: null };

/** What a change did to the lines it changed. */
export type QuickDiffChangeType = 'added' | 'deleted' | 'modified';

/** One change of a file against one of its versions. */
export interface QuickDiffChange {
	readonly change: CodeEditorLineChange;
	readonly kind: CodeEditorQuickDiffKind;
}

/** A version's changes to a file, and the version's text that a change replaced, by its lines. */
interface QuickDiffSide {
	readonly changes: readonly CodeEditorLineChange[];
	/** The text of the original lines a change replaced, its last line's break left out. */
	readonly originalText: (change: CodeEditorLineChange) => string;
}

/** The modified lines a change covers, as `[start, end)`; a deletion's are none, after its line. */
function modifiedLines(change: CodeEditorLineChange): readonly [number, number] {
	const { modifiedEndLineNumber: end, modifiedStartLineNumber: start } = change;
	return end === 0 ? [start + 1, start + 1] : [start, end + 1];
}

function originalLength({ originalEndLineNumber, originalStartLineNumber }: CodeEditorLineChange) {
	return originalEndLineNumber === 0 ? 0 : originalEndLineNumber - originalStartLineNumber + 1;
}

/** VS Code's order of changes: by their modified lines, then their original ones. */
function compare(left: CodeEditorLineChange, right: CodeEditorLineChange): number {
	return (
		left.modifiedStartLineNumber - right.modifiedStartLineNumber ||
		left.modifiedEndLineNumber - right.modifiedEndLineNumber ||
		left.originalStartLineNumber - right.originalStartLineNumber ||
		left.originalEndLineNumber - right.originalEndLineNumber
	);
}

/** Whether two changes are the same, as one compared before and after a new diff. */
export function sameQuickDiffChange(
	left: CodeEditorLineChange,
	right: CodeEditorLineChange,
): boolean {
	return compare(left, right) === 0;
}

/** What a change did, as the sides it is empty on tell. */
export function quickDiffChangeType(change: CodeEditorLineChange): QuickDiffChangeType {
	if (change.originalEndLineNumber === 0) return 'added';
	return change.modifiedEndLineNumber === 0 ? 'deleted' : 'modified';
}

/** The last line a change shows at: its own last, or the line that deleted lines followed. */
export function quickDiffEndLine(change: CodeEditorLineChange): number {
	if (change.modifiedEndLineNumber !== 0) return change.modifiedEndLineNumber;
	return Math.max(change.modifiedStartLineNumber, 1);
}

/** How many lines a change takes inline: the ones it removed over the ones it added. */
export function quickDiffHeight(change: CodeEditorLineChange): number {
	const { modifiedEndLineNumber, modifiedStartLineNumber } = change;
	const modified =
		modifiedEndLineNumber === 0 ? 0 : modifiedEndLineNumber - modifiedStartLineNumber + 1;
	return modified + originalLength(change);
}

/** Whether a change shows at a line, as the gutter marks it. */
export function quickDiffMeetsLine(change: CodeEditorLineChange, line: number): boolean {
	const { modifiedEndLineNumber: end, modifiedStartLineNumber: start } = change;
	if (line === 1 && start === 0 && end === 0) return true;
	return line >= start && line <= (end || start);
}

/** Whether two changes' modified lines share a line or follow one another directly. */
export function quickDiffTouches(left: CodeEditorLineChange, right: CodeEditorLineChange): boolean {
	const [leftStart, leftEnd] = modifiedLines(left);
	const [rightStart, rightEnd] = modifiedLines(right);
	return leftStart <= rightEnd && rightStart <= leftEnd;
}

/**
 * A file's changes against its versions, in VS Code's order. A change against the last commit that
 * the index's version has as well is left out: the same modified lines, in place of the same text.
 */
export function combineQuickDiffChanges(
	primary: QuickDiffSide | null,
	secondary: QuickDiffSide | null,
): readonly QuickDiffChange[] {
	const repeats = (change: CodeEditorLineChange): boolean => {
		const [start, end] = modifiedLines(change);
		const same = primary?.changes.find((each) => {
			const [eachStart, eachEnd] = modifiedLines(each);
			return (
				eachStart === start && eachEnd === end && originalLength(each) === originalLength(change)
			);
		});
		return (
			primary !== null &&
			secondary !== null &&
			same !== undefined &&
			primary.originalText(same) === secondary.originalText(change)
		);
	};
	const changes: QuickDiffChange[] = [];
	for (const change of primary?.changes ?? []) changes.push({ change, kind: 'primary' });
	for (const change of secondary?.changes ?? []) {
		if (!repeats(change)) changes.push({ change, kind: 'secondary' });
	}
	return changes.sort((left, right) => compare(left.change, right.change));
}

/**
 * The first change that ends at or after `line`, or, exclusive of the line, starts after it; the
 * first change where none does. Only changes of `kind` count where one is given.
 */
export function nextQuickDiffChange(
	changes: readonly QuickDiffChange[],
	line: number,
	inclusive: boolean,
	kind?: CodeEditorQuickDiffKind,
): number {
	const found = changes.findIndex(
		(each) =>
			(kind === undefined || each.kind === kind) &&
			(inclusive
				? quickDiffEndLine(each.change) >= line
				: each.change.modifiedStartLineNumber > line),
	);
	return Math.max(found, 0);
}

/**
 * The last change that starts at or before `line`, or, exclusive of the line, ends before it; the
 * last change where none does.
 */
export function previousQuickDiffChange(
	changes: readonly QuickDiffChange[],
	line: number,
	inclusive: boolean,
): number {
	for (const [index, { change }] of [...changes.entries()].reverse()) {
		const found = inclusive
			? change.modifiedStartLineNumber <= line
			: quickDiffEndLine(change) < line;
		if (found) return index;
	}
	return changes.length - 1;
}
