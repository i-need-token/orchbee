import { relativeFilePath, type FilePathRules } from '../../file-session';
import {
	scmRepositoryKind,
	scmRepositoryParents,
	type ScmPlacedRepository,
	type ScmRepositoryKind,
} from '../../source-control';
import { folderName } from './worktree-text';

/** A repository as the bar's switcher lists it. */
export interface GraphRepositoryRow {
	/** How many of the listed repositories it stands under, one below the other. */
	readonly depth: number;
	readonly kind: ScmRepositoryKind;
	/** Its folder's name. */
	readonly name: string;
	/** Its top folder, which names it to Git. */
	readonly repository: string;
	/**
	 * Where it lies: its path below the folder the files start at, or its whole path outside that
	 * folder. Null where its name says as much, and until the machine has said how it spells paths.
	 */
	readonly where: string | null;
}

function whereOf(
	repository: string,
	name: string,
	rules: FilePathRules | null,
	root: string | null,
): string | null {
	if (rules === null) return null;
	const below = root === null ? repository : relativeFilePath(repository, root, rules);
	return below === '' || below === name ? null : below;
}

/**
 * The repositories a session shows, in its order and nested as Source Control nests them: a
 * submodule under the repository that declares it, and a linked worktree under the one that holds
 * its main working tree. Until the machine has said how it spells paths they stand side by side.
 */
export function repositoryRows(
	repositories: readonly ScmPlacedRepository[],
	rules: FilePathRules | null,
	root: string | null,
): readonly GraphRepositoryRow[] {
	const parents =
		rules === null ? new Map<string, string>() : scmRepositoryParents(repositories, rules);
	const rows: GraphRepositoryRow[] = [];
	const listUnder = (parent: string | null, depth: number): void => {
		for (const each of repositories) {
			const { repository } = each;
			if ((parents.get(repository) ?? null) !== parent) continue;
			const name = folderName(repository);
			rows.push({
				depth,
				kind: rules === null ? 'repository' : scmRepositoryKind(each, repositories, rules),
				name,
				repository,
				where: whereOf(repository, name, rules, root),
			});
			listUnder(repository, depth + 1);
		}
	};
	listUnder(null, 0);
	return rows;
}

/**
 * The rows whose name or place holds what is typed, ignoring letter case and surrounding spaces. A
 * search lists them side by side, since the row one stood under may not match.
 */
export function matchingRepositoryRows(
	rows: readonly GraphRepositoryRow[],
	query: string,
): readonly GraphRepositoryRow[] {
	const wanted = query.trim().toLocaleLowerCase();
	if (wanted === '') return rows;
	return rows
		.filter(
			({ name, where }) =>
				name.toLocaleLowerCase().includes(wanted) ||
				where?.toLocaleLowerCase().includes(wanted) === true,
		)
		.map((row) => (row.depth === 0 ? row : { ...row, depth: 0 }));
}
