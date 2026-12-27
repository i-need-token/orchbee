import { filePathParent, relativeFilePath, type FilePathRules } from '../../file-session';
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
	/**
	 * Where it lies, as a search reads it: its path below the folder the files start at, or its whole
	 * path outside that folder, and nothing for that folder itself. Null until the machine has said
	 * how it spells paths.
	 */
	readonly place: string | null;
	/** Its top folder, which names it to Git. */
	readonly repository: string;
	/**
	 * The folder it lies in, as its row shows it: `place` without its last folder, which the name
	 * beside it says already. Null where that leaves nothing, as for one that lies directly in the
	 * files' folder, and while `place` is.
	 */
	readonly where: string | null;
}

/** Where a repository lies, whole for a search and without its own folder for its row. */
function placeOf(
	repository: string,
	rules: FilePathRules | null,
	root: string | null,
): Pick<GraphRepositoryRow, 'place' | 'where'> {
	if (rules === null) return { place: null, where: null };
	const place = root === null ? repository : relativeFilePath(repository, root, rules);
	return { place, where: filePathParent(place, rules) };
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
			rows.push({
				depth,
				kind: rules === null ? 'repository' : scmRepositoryKind(each, repositories, rules),
				name: folderName(repository),
				repository,
				...placeOf(repository, rules, root),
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
			({ name, place }) =>
				name.toLocaleLowerCase().includes(wanted) ||
				place?.toLocaleLowerCase().includes(wanted) === true,
		)
		.map((row) => (row.depth === 0 ? row : { ...row, depth: 0 }));
}
