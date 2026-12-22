import {
	filePathKey,
	filePathParent,
	isFilePathWithin,
	type FilePathRules,
} from '../../file-session';
import type { StandingTerminal } from './standingTerminals';

/** Compares paths as loosely as any machine does, where one terminal too many does no harm. */
const WINDOWS_RULES: FilePathRules = { caseSensitive: false, os: 'windows', separator: '\\' };
const POSIX_RULES: FilePathRules = { caseSensitive: false, os: 'macos', separator: '/' };

/**
 * The terminals whose Source Control may show a repository, the likeliest first: one that stands at
 * its top, one inside it, and one right above it. Others in the same places show the same.
 */
export function terminalsNear(
	standing: readonly StandingTerminal[],
	repository: string,
): readonly string[] {
	const rules = repository.includes('\\') ? WINDOWS_RULES : POSIX_RULES;
	const parent = filePathParent(repository, rules);
	const isAt = (folder: string, path: string): boolean =>
		filePathKey(folder, rules) === filePathKey(path, rules);
	const near = [
		standing.find(({ folder }) => isAt(folder, repository)),
		standing.find(
			({ folder }) => !isAt(folder, repository) && isFilePathWithin(folder, repository, rules),
		),
		parent === null ? undefined : standing.find(({ folder }) => isAt(folder, parent)),
	];
	return near.flatMap((each) => each?.terminal ?? []);
}
