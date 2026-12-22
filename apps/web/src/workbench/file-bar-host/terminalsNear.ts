import { filePathKey, filePathParent, isFilePathWithin } from '../../file-session';
import { looseRulesOf } from './looseRulesOf';
import type { StandingTerminal } from './standingTerminals';

/**
 * The terminals whose Source Control may show a repository, the likeliest first: one that stands at
 * its top, one inside it, and one right above it. Others in the same places show the same.
 */
export function terminalsNear(
	standing: readonly StandingTerminal[],
	repository: string,
): readonly string[] {
	const rules = looseRulesOf(repository);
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
