import type { WorkbenchWorkspaceLocationLine } from './workbench-workspace-location-line';

/** A Workspace row's second line: all but a folder's say that Git answers where it stands. */
type WorktreeRowLine = WorkbenchWorkspaceLocationLine;

/** What the sidebar knows of Git where a Workspace stands. */
export interface WorktreeRowsEvidence {
	readonly line: WorktreeRowLine | null;
	/**
	 * The last discovery that settled, with the line the row showed when it began, so a move or a
	 * branch switch outdates it.
	 */
	readonly settled: { readonly git: boolean; readonly line: WorktreeRowLine | null } | null;
}

/** Whether two of a row's second lines say the same: an answer begun under one speaks for the other. */
export function sameWorktreeRowLine(
	left: WorktreeRowLine | null,
	right: WorktreeRowLine | null,
): boolean {
	return left === null || right === null
		? left === right
		: left.kind === right.kind && left.text === right.text && left.branch === right.branch;
}

/** Whether a row's second line says that Git answers where the Workspace stands. */
export function lineSaysGit(line: WorktreeRowLine | null): boolean {
	return line !== null && line.kind !== 'folder';
}

/**
 * Worktree rows show only where Git is known, decided before the menu paints, so a Workspace outside
 * Git never shows them, not even while its first read runs. The last settled discovery decides while
 * the row still shows what it showed then: one that found Git shows the rows, and any failure hides
 * them. Otherwise only a row that Git said something for shows them; a folder alone says nothing.
 */
export function worktreeRowsShown({ line, settled }: WorktreeRowsEvidence): boolean {
	if (settled !== null && sameWorktreeRowLine(settled.line, line)) return settled.git;
	return lineSaysGit(line);
}
