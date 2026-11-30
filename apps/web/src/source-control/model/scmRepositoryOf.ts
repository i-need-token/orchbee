import { isFilePathWithin, type FilePathRules } from '../../file-session';
import type { ScmRepositoryState, ScmWorkspaceState } from './ScmWorkspace';

/** The innermost listed repository whose folder holds the file, as VS Code's Git finds a file's. */
export function scmRepositoryOf(
	{ repositories }: ScmWorkspaceState,
	path: string,
	rules: FilePathRules,
): ScmRepositoryState | null {
	let innermost: ScmRepositoryState | null = null;
	for (const each of repositories) {
		const { repository } = each.summary;
		if (!isFilePathWithin(path, repository, rules)) continue;
		if (innermost === null || isFilePathWithin(repository, innermost.summary.repository, rules)) {
			innermost = each;
		}
	}
	return innermost;
}
