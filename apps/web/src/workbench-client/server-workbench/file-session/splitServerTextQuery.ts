import type { FileTextQuery } from '../../../file-session';

type Folder = FileTextQuery['folders'][number];

/** A folder of a query with one of its includes, or with none when it has none. */
interface FolderInclude {
	readonly include: string | null;
	readonly path: string;
}

/** The characters Windows bounds a command line to, rg's path and options aside. */
const MAXIMUM_COMMAND_LINE = 32_767 - 1500;

/**
 * The characters that globs take on rg's command line, which the backend hands every leading run of an
 * include's segments, so that it reads the folders down to it, anchored, behind `-g` and quoted where
 * it must be.
 */
function globArguments(globs: readonly string[]): number {
	let characters = 0;
	for (const glob of globs) {
		let end = glob.indexOf('/');
		while (end >= 0) {
			characters += end + 7;
			end = glob.indexOf('/', end + 1);
		}
		characters += glob.length + 7;
	}
	return characters;
}

/** Whether rg's command line for one folder takes the query's pattern and globs. */
function fitsCommandLine({ excludes, includes, pattern }: FileTextQuery, folder: Folder): boolean {
	const globs = globArguments([...includes, ...excludes, ...folder.includes]);
	// Escaped and quoted, a pattern takes up to twice its length.
	return globs + 2 * pattern.length <= MAXIMUM_COMMAND_LINE;
}

function joinIncludes(pairs: readonly FolderInclude[]): Folder[] {
	const folders: { readonly includes: string[]; readonly path: string }[] = [];
	for (const { include, path } of pairs) {
		let folder = folders.at(-1);
		if (folder?.path !== path) {
			folder = { includes: [], path };
			folders.push(folder);
		}
		if (include !== null) folder.includes.push(include);
	}
	return folders;
}

/**
 * The queries that together search what `query` does, each as the Server takes one: `fits` says
 * whether a request can carry it. One whose folders name too much is halved, by their includes where
 * it has few of them; one that cannot be is left as it is.
 */
export function splitServerTextQuery(
	query: FileTextQuery,
	fits: (query: FileTextQuery) => boolean,
): readonly FileTextQuery[] {
	const { folders } = query;
	if (folders.every((folder) => fitsCommandLine(query, folder)) && fits(query)) return [query];
	const pairs = folders.flatMap(({ includes, path }): FolderInclude[] =>
		includes.length === 0
			? [{ include: null, path }]
			: includes.map((include) => ({ include, path })),
	);
	if (pairs.length < 2) return [query];
	const half = Math.ceil(pairs.length / 2);
	return [pairs.slice(0, half), pairs.slice(half)].flatMap((part) =>
		splitServerTextQuery({ ...query, folders: joinIncludes(part) }, fits),
	);
}
