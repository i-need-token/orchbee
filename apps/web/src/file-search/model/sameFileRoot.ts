import type { FileRoot } from '../../file-session';

/** Whether a root is the one before it, in the same state; nothing is before the first. */
export function sameFileRoot(before: FileRoot | null, root: FileRoot): boolean {
	if (before === null || before.state !== root.state) return false;
	return before.state === 'none' || root.state === 'none' || before.path === root.path;
}
