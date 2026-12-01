import {
	filePathKey,
	type FilePathRules,
	type FileTextFile,
	type FileTextQuery,
} from '../../file-session';
import { compareSearchPaths, isNewFilePath } from '../model';
import {
	joinedTextSearchResults,
	textSearchFileResult,
	textSearchRowId,
	type TextSearchFileResult,
	type TextSearchGroup,
	type TextSearchMatchRow,
	type TextSearchTarget,
} from './text-search-results';
import { textSearchFolderIndex } from './textSearchFolderIndex';

interface FoundFile {
	/** The rows dismissed, which stay out as the file's text is searched again. */
	readonly dismissed: ReadonlySet<string>;
	readonly file: TextSearchFileResult;
	/** The place of its folder among those searched, or -1 for none. */
	readonly group: number;
}

/** What the results show: the files with rows, in the places they lie in. */
export interface FoundResults {
	readonly fileCount: number;
	/** The places the results lie in, each with files, in the order VS Code lists them. */
	readonly groups: readonly TextSearchGroup[];
	readonly resultCount: number;
}

const NO_ROWS: ReadonlySet<string> = new Set();

/**
 * The files a search found and the rows left of each, as VS Code's search model keeps them: a file
 * without rows left shows no more, but one that its text's edits left without keeps its place, where
 * the rows later edits bring show.
 */
export class FoundFiles {
	readonly query: FileTextQuery;
	/** By file key, in the order the results showed them last. */
	#files = new Map<string, FoundFile>();
	readonly #folders: readonly string[];
	readonly #rules: FilePathRules;

	constructor(query: FileTextQuery, rules: FilePathRules) {
		this.query = query;
		this.#folders = query.folders.map(({ path }) => path);
		this.#rules = rules;
	}

	/** How many files it keeps, those without rows left among them. */
	get size(): number {
		return this.#files.size;
	}

	/** Whether it keeps a file. */
	has(key: string): boolean {
		return this.#files.has(key);
	}

	/** The rows left of a file; undefined for one it does not keep. */
	rows(key: string): readonly TextSearchMatchRow[] | undefined {
		return this.#files.get(key)?.file.matches;
	}

	/** Adds files the search found. */
	add(files: readonly FileTextFile[]): void {
		for (const found of files) {
			const file = textSearchFileResult(found, this.#rules);
			if (file.matches.length === 0) continue;
			const earlier = this.#files.get(file.key);
			this.#files.set(
				file.key,
				earlier === undefined
					? {
							dismissed: NO_ROWS,
							file,
							group: textSearchFolderIndex(file.path, this.#folders, this.#rules),
						}
					: // A file's matches can come in more than one batch, which join as VS Code's results do.
						{ ...earlier, file: joinedTextSearchResults(earlier.file, file) },
			);
		}
	}

	/** Takes rows out for good, and whole files until the search finds them again. */
	dismiss(targets: readonly TextSearchTarget[]): void {
		for (const { file, rows } of targets) {
			const found = this.#files.get(file.key);
			if (found === undefined) continue;
			if (rows === null) {
				this.#files.delete(file.key);
				continue;
			}
			const dismissed = new Set([...found.dismissed, ...rows.map(textSearchRowId)]);
			this.#leave(
				{ ...found, dismissed },
				found.file.matches.filter((row) => !dismissed.has(textSearchRowId(row))),
			);
		}
	}

	/** Leaves a file the rows a replace left of it, or takes out one it replaced whole. */
	replaced(key: string, rows: readonly TextSearchMatchRow[], whole: boolean): void {
		const found = this.#files.get(key);
		if (whole) this.#files.delete(key);
		else if (found !== undefined) this.#leave(found, rows);
	}

	/** Takes the rows the search finds in a file's text now; undefined for none. */
	searchedAgain(key: string, again: FileTextFile | undefined): void {
		const found = this.#files.get(key);
		if (found === undefined) return;
		const rows = again === undefined ? [] : textSearchFileResult(again, this.#rules).matches;
		this.#leave(
			found,
			rows.filter((row) => !found.dismissed.has(textSearchRowId(row))),
		);
	}

	/**
	 * Keeps those of the new files that tabs show, by key, with the words that name their tabs, and
	 * answers whether that changed any.
	 */
	keepNewFiles(shown: ReadonlyMap<string, string | undefined>): boolean {
		let changed = false;
		for (const [key, found] of this.#files) {
			const { file } = found;
			if (!isNewFilePath(file.path)) continue;
			const words = shown.get(key);
			if (!shown.has(key)) this.#files.delete(key);
			else if (file.words === words) continue;
			else this.#files.set(key, { ...found, file: { ...file, words } });
			changed = true;
		}
		return changed;
	}

	/** Takes out the files at or below deleted paths, and answers whether there were any. */
	delete(paths: readonly string[]): boolean {
		const { separator } = this.#rules;
		const deleted = new Set(paths.map((path) => filePathKey(path, this.#rules)));
		const before = this.#files.size;
		for (const key of this.#files.keys()) {
			for (let end = key.length; end > 0; end = key.lastIndexOf(separator, end - 1)) {
				if (!deleted.has(key.slice(0, end))) continue;
				this.#files.delete(key);
				break;
			}
		}
		return this.#files.size < before;
	}

	results(): FoundResults {
		const entries = [...this.#files.values()];
		const last = this.#folders.length;
		// The files found outside every folder show after those in one.
		const place = ({ group }: FoundFile): number => (group === -1 ? last : group);
		entries.sort(
			(one, other) =>
				place(one) - place(other) ||
				compareSearchPaths(one.file.path, other.file.path, this.#rules.separator),
		);
		this.#files = new Map(entries.map((found) => [found.file.key, found]));
		const groups: { files: TextSearchFileResult[]; folder: string | null }[] = [];
		let fileCount = 0;
		let resultCount = 0;
		for (const { file, group } of entries) {
			if (file.matches.length === 0) continue;
			const folder = this.#folders[group] ?? null;
			let shown = groups.at(-1);
			if (shown === undefined || shown.folder !== folder) {
				shown = { files: [], folder };
				groups.push(shown);
			}
			shown.files.push(file);
			fileCount += 1;
			resultCount += file.matches.length;
		}
		return { fileCount, groups, resultCount };
	}

	#leave(found: FoundFile, matches: readonly TextSearchMatchRow[]): void {
		this.#files.set(found.file.key, { ...found, file: { ...found.file, matches } });
	}
}
