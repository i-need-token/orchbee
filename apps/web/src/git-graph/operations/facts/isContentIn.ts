import type { GitComparedChange } from '../../../file-session';

/**
 * Whether what a branch changed is in another one although its commits are not, as after a squash
 * merge: no file it changed since the two parted differs between them now.
 */
export function isContentIn(
	changed: readonly GitComparedChange[],
	differs: readonly GitComparedChange[],
): boolean {
	const paths = new Set(differs.flatMap(({ original, path }) => [path, original ?? path]));
	return changed.every(({ original, path }) => !paths.has(path) && !paths.has(original ?? path));
}
