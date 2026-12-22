import { filePathParent, isFilePathWithin } from '../../file-session';
import { looseRulesOf } from './looseRulesOf';
import type { StandingTerminal } from './standingTerminals';

/**
 * The terminal that may tell of a repository around a file further in than the one known, as of a
 * worktree inside its own repository: the one that shares the deepest folder with the file below the
 * known one's top.
 */
export function terminalFurtherIn(
	standing: readonly StandingTerminal[],
	file: string,
	repository: string,
): string | null {
	const rules = looseRulesOf(repository);
	let folder = filePathParent(file, rules);
	while (folder !== null && !isFilePathWithin(repository, folder, rules)) {
		const around = folder;
		const inside = standing.find((each) => isFilePathWithin(each.folder, around, rules));
		if (inside !== undefined) return inside.terminal;
		folder = filePathParent(folder, rules);
	}
	return null;
}
