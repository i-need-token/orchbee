import type { FileError } from '../../../file-session';

/** The names of files that Git lists below what it refuses, each behind a tab. */
const LISTED_FILE = /^\t(.+)$/gmu;

/** Whether uncommitted changes, or new files, kept Git from doing something, so that it did nothing. */
export function isInTheWay({ detail = '', gitErrorCode }: FileError): boolean {
	return (
		gitErrorCode === 'dirty-work-tree' ||
		gitErrorCode === 'local-changes-overwritten' ||
		// Git tells new files in the way with other words than changed ones.
		detail.includes('would be overwritten by')
	);
}

/** Whether Git did a part and waits for the person to decide what stays. */
export function isStoppedByConflicts({ gitErrorCode }: FileError): boolean {
	return (
		gitErrorCode === 'cherry-pick-conflict' ||
		gitErrorCode === 'conflict' ||
		gitErrorCode === 'revert-conflict'
	);
}

/** Whether there was nothing to commit, as where the branch has the changes already. */
export function isNothingToCommit({ gitErrorCode }: FileError): boolean {
	return gitErrorCode === 'nothing-to-commit';
}

/** The files Git would have overwritten. */
export function filesInTheWay({ detail = '' }: FileError): readonly string[] {
	return [...detail.matchAll(LISTED_FILE)].map(([, path = '']) => path);
}
