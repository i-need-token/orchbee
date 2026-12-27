import {
	filePathKey,
	filePathParent,
	isFilePathWithin,
	type FilePathRules,
	type GitRepositorySummary,
} from '../../file-session';

/** What VS Code's Git tells repositories apart by: one, a submodule of one, or a linked worktree. */
export type ScmRepositoryKind = 'repository' | 'submodule' | 'worktree';

/**
 * What places a repository among the others: its top folder, the submodules it declares, and the Git
 * directory a linked worktree shares.
 */
export type ScmPlacedRepository = Pick<
	GitRepositorySummary,
	'commonDirectory' | 'repository' | 'submodules'
>;

/** The listed repository that declares this one as its submodule; null for none. */
function superproject(
	repository: string,
	repositories: readonly ScmPlacedRepository[],
	rules: FilePathRules,
): string | null {
	const key = filePathKey(repository, rules);
	const declaring = repositories.find(({ submodules }) =>
		submodules?.paths.some((path) => filePathKey(path, rules) === key),
	);
	return declaring?.repository ?? null;
}

export function scmRepositoryKind(
	{ commonDirectory, repository }: ScmPlacedRepository,
	repositories: readonly ScmPlacedRepository[],
	rules: FilePathRules,
): ScmRepositoryKind {
	if (commonDirectory !== null) return 'worktree';
	return superproject(repository, repositories, rules) === null ? 'repository' : 'submodule';
}

/** The innermost listed repository that holds a folder outside its submodules; null for none. */
function holder(
	folder: string,
	repositories: readonly ScmPlacedRepository[],
	rules: FilePathRules,
): string | null {
	let innermost: string | null = null;
	for (const { repository, submodules } of repositories) {
		if (!isFilePathWithin(folder, repository, rules)) continue;
		if (submodules?.paths.some((path) => isFilePathWithin(folder, path, rules))) continue;
		if (innermost === null || isFilePathWithin(repository, innermost, rules)) {
			innermost = repository;
		}
	}
	return innermost;
}

/**
 * The listed repository each is shown under, as VS Code's Git nests them: a submodule under its
 * superproject, and a linked worktree under the repository that holds its main working tree. A
 * repository missing here is at the top.
 */
export function scmRepositoryParents(
	repositories: readonly ScmPlacedRepository[],
	rules: FilePathRules,
): ReadonlyMap<string, string> {
	const parents = new Map<string, string>();
	/** Whether `repository` is at or above `from`, which no row may be shown under itself by. */
	const isAbove = (repository: string, from: string): boolean => {
		for (let at: string | undefined = from; at !== undefined; at = parents.get(at)) {
			if (at === repository) return true;
		}
		return false;
	};
	for (const { commonDirectory, repository } of repositories) {
		const main =
			commonDirectory === null
				? superproject(repository, repositories, rules)
				: filePathParent(commonDirectory, rules);
		const parent = main === null ? null : holder(main, repositories, rules);
		if (parent !== null && !isAbove(repository, parent)) parents.set(repository, parent);
	}
	return parents;
}
