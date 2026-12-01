import type { FileNameComparer } from '../../file-session';
import { scmNameOf } from './scmNameOf';
import type {
	ScmRepositoriesViewState,
	ScmRepositorySelectionMode,
	ScmRepositorySortKey,
} from './scm-view-state';

interface ScmRepositoryOrder {
	/** VS Code's `compareFileNames` for the locale. */
	readonly compareNames: FileNameComparer;
	/** The Worker's separator. */
	readonly separator: '/' | '\\';
	readonly sortKey: ScmRepositorySortKey;
}

/** VS Code's order of repository paths: a folder at a time, and what holds a repository before it. */
function compareRepositoryPaths(
	one: string,
	other: string,
	{ compareNames, separator }: ScmRepositoryOrder,
): number {
	const folders = one.split(separator);
	const otherFolders = other.split(separator);
	for (const [index, folder] of folders.entries()) {
		const otherFolder = otherFolders[index];
		if (otherFolder === undefined) break;
		const order = compareNames(folder, otherFolder);
		if (order !== 0) return order;
	}
	return folders.length - otherFolders.length;
}

/**
 * Repository paths, given as discovery found them, in the order the Repositories list shows them: as
 * they are, by name and then by path, or by path.
 */
export function sortScmRepositories(
	repositories: readonly string[],
	order: ScmRepositoryOrder,
): readonly string[] {
	const { compareNames, separator, sortKey } = order;
	if (sortKey === 'discovery-time') return repositories;
	return [...repositories].sort((one, other) => {
		const names =
			sortKey === 'name' ? compareNames(scmNameOf(one, separator), scmNameOf(other, separator)) : 0;
		return names === 0 ? compareRepositoryPaths(one, other, order) : names;
	});
}

/**
 * The repositories of a sorted list that Changes shows. Several are those not hidden, in the order
 * they were chosen while the list is in discovery's order, as in VS Code, and in the list's otherwise;
 * a single one is the last chosen. Where that leaves none, the first one shows.
 */
export function visibleScmRepositories(
	repositories: readonly string[],
	{ hidden, order, sortKey }: ScmRepositoriesViewState,
	mode: ScmRepositorySelectionMode,
): readonly string[] {
	const first = repositories.slice(0, 1);
	if (mode === 'single') {
		const chosen = order.find((repository) => repositories.includes(repository));
		return chosen === undefined ? first : [chosen];
	}
	const visible = repositories.filter((repository) => !hidden.includes(repository));
	if (visible.length === 0) return first;
	if (sortKey !== 'discovery-time') return visible;
	const chosen = order.filter((repository) => visible.includes(repository));
	return [...chosen, ...visible.filter((repository) => !chosen.includes(repository))];
}

/**
 * The view once the person has Changes show `visible` of the listed `repositories`. What it says of
 * repositories that are not listed now stays for when they are.
 */
export function showScmRepositories(
	view: ScmRepositoriesViewState,
	repositories: readonly string[],
	visible: readonly string[],
	mode: ScmRepositorySelectionMode,
): ScmRepositoriesViewState {
	const order = [...visible, ...view.order.filter((repository) => !visible.includes(repository))];
	if (mode === 'single') return { ...view, order };
	return {
		...view,
		hidden: [
			...repositories.filter((repository) => !visible.includes(repository)),
			...view.hidden.filter((repository) => !repositories.includes(repository)),
		],
		order,
	};
}
