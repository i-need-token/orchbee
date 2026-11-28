import type { SourceControlPickEntry } from '../types/source-control-ports';

interface ScmRepositoryPickOptions {
	/** The label of the item that picks every repository. */
	readonly allLabel: string;
	/** VS Code's `compareFileNames` for the locale. */
	readonly compareNames: (one: string, other: string) => number;
	/** The separator of the machine holding the repositories. */
	readonly separator: string;
}

/** The last path segment, the label VS Code's repository pickers show. */
function lastSegment(path: string, separator: string): string {
	const trimmed = path.endsWith(separator) ? path.slice(0, -separator.length) : path;
	return trimmed.slice(trimmed.lastIndexOf(separator) + 1) || path;
}

/**
 * VS Code's repository picker: each repository by its folder's name over its path, sorted by name,
 * and All Repositories after them when there are several. Each item's value is the paths it picks.
 */
export function scmRepositoryPickEntries(
	repositories: readonly string[],
	{ allLabel, compareNames, separator }: ScmRepositoryPickOptions,
): SourceControlPickEntry<readonly string[]>[] {
	const sorted = repositories
		.map((path) => ({ label: lastSegment(path, separator), path }))
		.sort((one, other) => compareNames(one.label, other.label));
	const entries: SourceControlPickEntry<readonly string[]>[] = sorted.map(({ label, path }) => ({
		description: path,
		id: path,
		kind: 'item',
		label,
		value: [path],
	}));
	if (sorted.length > 1) {
		entries.push(
			{ kind: 'separator' },
			{ id: '', kind: 'item', label: allLabel, value: sorted.map(({ path }) => path) },
		);
	}
	return entries;
}
