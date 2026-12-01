import {
	filePathKey,
	filePathParent,
	isFilePathWithin,
	relativeFilePath,
	type FilePathRules,
	type FileTextQuery,
} from '../../file-session';
import { FILE_SEARCH_DEFAULT_EXCLUDES } from './file-search-excludes';
import { compileSearchGlobs, escapeSearchGlob, splitSearchGlobs } from './search-globs';

/** What the Search view's boxes and toggles hold. */
export interface TextSearchInput {
	readonly caseSensitive: boolean;
	/** The files to exclude box, comma separated. */
	readonly excludes: string;
	/** The files to include box, comma separated. */
	readonly includes: string;
	/**
	 * What Search only in Changed Files and Search only in Open Editors, of which one at most is on,
	 * keep the search to, among the files the boxes name; null for all of those.
	 */
	readonly only: 'changed-files' | 'open-editors' | null;
	readonly pattern: string;
	readonly regex: boolean;
	/** Use Exclude Settings and Ignore Files. */
	readonly useExcludeSettings: boolean;
	readonly wholeWord: boolean;
}

/** A text search as it reaches the backend, and which files found beside it belong to it. */
export interface TextSearchPlan {
	/** Whether a file the backend does not search for it, such as an open tab, belongs to it. */
	readonly admits: (path: string) => boolean;
	/**
	 * The backend's query, whose folders an exclude or the files searched only may leave empty, so only
	 * open files are searched.
	 */
	readonly query: FileTextQuery;
}

/** VS Code's `search.maxResults`. */
const MAXIMUM_RESULTS = 20_000;

/** A folder of the boxes, with the globs its files must match; none means every file. */
interface SearchPath {
	readonly path: string;
	patterns: string[] | null;
}

function isAbsolute(path: string, rules: FilePathRules): boolean {
	return rules.os === 'windows' ? /^(?:[A-Za-z]:)?[/\\]/u.test(path) : path.startsWith('/');
}

/** A path of the boxes, absolute or starting with `./`, `../`, `.\` or `..\`, as VS Code tells them. */
function isSearchPath(segment: string, rules: FilePathRules): boolean {
	return isAbsolute(segment, rules) || /^\.\.?(?:[/\\]|$)/u.test(segment);
}

/** `foo` as VS Code's `expandGlobalGlob` widens it: anywhere, and everything below it. */
function anywhere(pattern: string): string[] {
	return [`**/${pattern}/**`, `**/${pattern}`].map((glob) => glob.replaceAll('**/**', '**'));
}

/** Slashes for backslashes, without a leading `./` or trailing slashes, as VS Code normalizes a glob. */
function normalizeGlob(pattern: string): string {
	return pattern.replaceAll('\\', '/').replace(/^\.\//u, '').replace(/\/+$/u, '');
}

/** A path with its `.` and `..` segments resolved, spelled with the machine's separator. */
function resolvePath(base: string, relative: string, rules: FilePathRules): string {
	const separators = rules.os === 'windows' ? /[/\\]/u : /\//u;
	const [first = '', ...rest] = base.split(separators);
	const segments = [...rest, ...relative.split(separators)].filter(
		(segment) => segment !== '' && segment !== '.',
	);
	const resolved: string[] = [];
	for (const segment of segments) {
		if (segment === '..') resolved.pop();
		else resolved.push(segment);
	}
	// A path's first segment is its root: empty for `/`, or a drive such as `C:`.
	const root = first === '' || /^[A-Za-z]:$/u.test(first) ? first : '';
	const head = root === '' && first !== '' ? [first] : [];
	return `${root}${rules.separator}${[...head, ...resolved].join(rules.separator)}`;
}

/** A search path's folder part and the glob after it, as VS Code's `splitGlobFromPath` cuts it. */
function splitGlobFromPath(searchPath: string): { glob: string | null; path: string } {
	const globCharacter = /[(){}*?[\]]/u.exec(searchPath);
	if (globCharacter !== null) {
		const before = searchPath.slice(0, globCharacter.index);
		const lastSlash = /[/\\|][^/\\]*$/u.exec(before);
		if (lastSlash !== null) {
			let path = searchPath.slice(0, lastSlash.index);
			if (!/[/\\]/u.test(path)) path += '/';
			return { glob: searchPath.slice(lastSlash.index + 1), path };
		}
	}
	return { glob: null, path: searchPath };
}

/** The folders and globs the boxes' search paths name, as VS Code's `expandSearchPathPatterns`. */
function expandSearchPaths(
	segments: readonly string[],
	root: string,
	rules: FilePathRules,
): SearchPath[] {
	const byKey = new Map<string, SearchPath>();
	for (const segment of segments) {
		const split = splitGlobFromPath(segment);
		const glob = split.glob === null ? null : normalizeGlob(split.glob);
		let path: string;
		let pattern: string | null = null;
		const slashed = split.path.replaceAll('\\', '/');
		if (isAbsolute(split.path, rules)) path = resolvePath(split.path, '', rules);
		else if (slashed === '..' || slashed.startsWith('../'))
			path = resolvePath(root, slashed, rules);
		else {
			path = root;
			pattern = normalizeGlob(slashed);
		}
		const joined =
			pattern !== null && pattern !== '' && glob !== null ? `${pattern}/${glob}` : null;
		const resolved = joined ?? (pattern === null || pattern === '' ? glob : pattern);
		let patterns: string[] = [];
		if (resolved !== null && resolved !== '') {
			patterns = resolved.endsWith('**') ? [resolved] : [resolved, `${resolved}/**`];
		}
		const key = filePathKey(path, rules);
		const existing = byKey.get(key);
		if (existing === undefined)
			byKey.set(key, { path, patterns: patterns.length === 0 ? null : patterns });
		else if (patterns.length > 0) existing.patterns = [...(existing.patterns ?? []), ...patterns];
	}
	return [...byKey.values()];
}

/** One box as VS Code's `parseSearchPaths` reads it: its folders, and its globs for every folder. */
function parseBox(
	text: string,
	root: string,
	rules: FilePathRules,
): { globs: string[]; searchPaths: SearchPath[] } {
	const segments = splitSearchGlobs(text, ',')
		.map((segment) => segment.trim())
		.filter((segment) => segment !== '');
	const globs = segments
		.filter((segment) => !isSearchPath(segment, rules))
		.map((segment) => segment.replace(/\/+$/u, '').replace(/\\+$/u, ''))
		.flatMap((segment) => anywhere(segment.startsWith('.') ? `*${segment}` : segment));
	const paths = segments.filter((segment) => isSearchPath(segment, rules));
	return { globs, searchPaths: expandSearchPaths(paths, root, rules) };
}

/** A typed exclude starting with `!` matches a literal `!`, as VS Code escapes the search box's. */
function literalExclude(glob: string): string {
	const trimmed = glob.trimStart();
	return trimmed.startsWith('!') ? `{!}${trimmed.slice(1)}` : glob;
}

function relativePath(folder: string, path: string): string {
	return path.slice(folder.length).replace(/^[/\\]+/u, '');
}

/**
 * The folders to search for files alone, as VS Code's query builder finds them: the root for those
 * below it, and otherwise each file's own, with a glob for each file. No glob escapes a brace, so any
 * character takes its place.
 */
function foldersOf(
	files: readonly string[],
	root: string,
	rules: FilePathRules,
): FileTextQuery['folders'] {
	const folders = new Map<string, { readonly includes: string[]; readonly path: string }>();
	for (const file of files) {
		const path = isFilePathWithin(file, root, rules) ? root : filePathParent(file, rules);
		if (path === null) continue;
		const key = filePathKey(path, rules);
		const folder = folders.get(key) ?? { includes: [], path };
		folders.set(key, folder);
		const relative = relativeFilePath(file, path, rules).split(rules.separator).join('/');
		folder.includes.push(escapeSearchGlob(relative).replaceAll(/[{}]/gu, '?'));
	}
	return [...folders.values()];
}

/**
 * Whether the pattern spans lines, as VS Code's query builder decides: it holds a line break, or as a
 * regular expression an `\n`, `\r` or `\W`.
 */
function spansLines(pattern: string, regex: boolean): boolean {
	if (pattern.includes('\n')) return true;
	if (!regex) return false;
	for (let index = 0; index < pattern.length; index += 1) {
		if (pattern[index] !== '\\') continue;
		index += 1;
		const next = pattern[index];
		if (next === 'n' || next === 'r' || next === 'W') return true;
	}
	return false;
}

/**
 * The text search VS Code's Search view runs for these boxes under `root`, at VS Code's default
 * settings: the includes' and excludes' globs widened to match anywhere, their folders searched in
 * place of the root, the default excludes and ignore files while Use Exclude Settings and Ignore
 * Files is on, links followed, a 20,000 result bound and one-line previews. Ignore files above the
 * root are left to the backend, which reads those up to the top of the Git working tree. With `files`
 * the search reads only those of them the boxes name, whatever the exclude settings and ignore files
 * say, as VS Code searches only changed files or open editors.
 */
export function planTextSearch(
	input: TextSearchInput,
	root: string,
	rules: FilePathRules,
	files: readonly string[] | null,
): TextSearchPlan {
	const include = parseBox(input.includes, root, rules);
	const exclude = parseBox(input.excludes, root, rules);
	const ignoreCase = !rules.caseSensitive;
	const searchPaths: readonly SearchPath[] =
		include.searchPaths.length > 0 ? include.searchPaths : [{ path: root, patterns: null }];
	// An exclude that names a folder whole leaves it out; one with globs excludes them in it.
	const excludedFolders = new Set<string>();
	const folderExcludes: string[] = [];
	for (const excluded of exclude.searchPaths) {
		const key = filePathKey(excluded.path, rules);
		if (!searchPaths.some((folder) => filePathKey(folder.path, rules) === key)) continue;
		if (excluded.patterns === null) excludedFolders.add(key);
		else folderExcludes.push(...excluded.patterns.map(literalExclude));
	}
	const folders = searchPaths
		.filter((folder) => !excludedFolders.has(filePathKey(folder.path, rules)))
		.map((folder) => ({ includes: folder.patterns ?? [], path: folder.path }));
	const userExcludes = exclude.globs.map(literalExclude);
	const excluded = compileSearchGlobs(userExcludes, ignoreCase);
	const included = compileSearchGlobs(include.globs, ignoreCase);
	const usingSearchPaths = include.searchPaths.length > 0;
	const folderIncludes = include.searchPaths.map((folder) => ({
		folder: folder.path,
		matches: folder.patterns === null ? null : compileSearchGlobs(folder.patterns, ignoreCase),
	}));
	// VS Code's `pathIncludedInQuery`, which decides for the open editors it searches itself.
	const admits = (path: string): boolean => {
		if (excluded(path)) return false;
		if (include.globs.length === 0 && !usingSearchPaths) return true;
		if (include.globs.length > 0 && included(path)) return true;
		return folderIncludes.some(
			({ folder, matches }) =>
				isFilePathWithin(path, folder, rules) &&
				(matches === null || matches(relativePath(folder, path))),
		);
	};
	const query: FileTextQuery = {
		caseSensitive: input.caseSensitive,
		context: 0,
		excludes: [
			...(input.useExcludeSettings ? FILE_SEARCH_DEFAULT_EXCLUDES : []),
			...userExcludes,
			...folderExcludes,
		],
		folders,
		followSymlinks: true,
		includes: include.globs,
		maxResults: MAXIMUM_RESULTS,
		multiline: spansLines(input.pattern, input.regex),
		pattern: input.pattern,
		preview: { charsPerLine: input.regex ? 10_000 : 1000, matchLines: 1 },
		regex: input.regex,
		useIgnoreFiles: input.useExcludeSettings,
		useParentIgnoreFiles: false,
		wholeWord: input.wholeWord,
	};
	if (files === null) return { admits, query };
	const searched = files.filter(admits);
	const keys = new Set(searched.map((file) => filePathKey(file, rules)));
	return {
		admits: (path) => keys.has(filePathKey(path, rules)),
		query: {
			...query,
			excludes: [],
			folders: foldersOf(searched, root, rules),
			includes: [],
			useIgnoreFiles: false,
		},
	};
}

/**
 * Why JavaScript cannot read the pattern as a regular expression, in the engine's own words, as VS
 * Code's search box checks it with the `u` flag before it searches; null for a pattern it reads.
 */
export function searchRegexError(input: Pick<TextSearchInput, 'pattern' | 'regex'>): string | null {
	if (!input.regex) return null;
	try {
		void new RegExp(input.pattern, 'u');
		return null;
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
}
