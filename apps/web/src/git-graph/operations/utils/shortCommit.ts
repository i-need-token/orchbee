import { SHORT_COMMIT } from '../../utils/short-commit';

/** The start of a commit's name, as much as the graph shows of it. */
export function shortCommit(commit: string): string {
	return commit.slice(0, SHORT_COMMIT);
}
