import type { FilePathRules, FileResource } from '../../file-session';
import type { FuzzyQuery } from '../model';
import type { QuickOpenListTarget } from './QuickOpenFileLists';
import { searchQuickOpenList, type QuickOpenSearched } from './searchQuickOpenList';
import type { QuickOpenTypedPaths } from './QuickOpenTypedPaths';
import { waited } from './waited';

/** VS Code's file query delayer: how long typing pauses before a search while no list is made. */
const SEARCH_DELAY_MILLISECONDS = 200;

const NO_SEARCH: QuickOpenSearched = Object.freeze({
	failure: null,
	limitHit: false,
	resources: [],
	truncated: false,
});

/** A file a text found, and how: the root's list found it, or a path typed names it. */
interface QuickOpenCandidate {
	readonly resource: FileResource;
	readonly source: 'file' | 'typed';
}

/** What a text's file search found, from which VS Code makes its file picks. */
type QuickOpenFilesFound =
	/** A path typed whole that names a file, which is then the only one. */
	| { readonly kind: 'typed'; readonly resource: FileResource }
	/** The files the root's list found, and the one a path typed below or past the root names. */
	| {
			readonly candidates: readonly QuickOpenCandidate[];
			readonly kind: 'searched';
			readonly searched: QuickOpenSearched;
	  };

interface QuickOpenFilesContext {
	/** The files that stay out of what the list and a path typed below the root find. */
	readonly excluded: ReadonlySet<string>;
	readonly paths: QuickOpenTypedPaths;
	/** The root, whose files the list holds and where a relative path starts; null for none. */
	readonly root: string | null;
	readonly rules: FilePathRules;
	/** The list to search now, asked for once no path typed whole named a file; null for none. */
	readonly target: () => QuickOpenListTarget | null;
}

/**
 * VS Code's file search for Quick Open's file picks. A path typed whole that names a file is the
 * only one; otherwise the root's list finds the files, after the typing delay while it is still
 * being made, and a path typed below or past the root that names a file joins them, once. Null
 * where nothing can be found, and once the signal aborts.
 */
export async function findQuickOpenFiles(
	query: FuzzyQuery,
	{ excluded, paths, root, rules, target: listTarget }: QuickOpenFilesContext,
	signal: AbortSignal,
): Promise<QuickOpenFilesFound | null> {
	const typed = await paths.resolve(query, rules, root);
	if (signal.aborted) return null;
	if (typed?.absolute === true) {
		const resource = await paths.stat(typed.path, rules, signal);
		if (signal.aborted) return null;
		if (resource !== null) return { kind: 'typed', resource };
	}
	const target = root === null ? null : listTarget();
	if (target === null && (typed === null || typed.absolute)) return null;
	if (target !== null && !target.loaded) {
		if (!(await waited(SEARCH_DELAY_MILLISECONDS, signal))) return null;
	}
	const [searched, typedBelow] = await Promise.all([
		target === null
			? Promise.resolve(NO_SEARCH)
			: searchQuickOpenList(target, query, rules, signal),
		typed === null || typed.absolute
			? Promise.resolve(null)
			: paths.stat(typed.path, rules, signal),
	]);
	if (signal.aborted) return null;
	const candidates: QuickOpenCandidate[] = [];
	for (const resource of searched.resources) {
		if (excluded.has(resource.key) || resource.key === typedBelow?.key) continue;
		candidates.push({ resource, source: 'file' });
	}
	if (typedBelow !== null && !excluded.has(typedBelow.key)) {
		candidates.push({ resource: typedBelow, source: 'typed' });
	}
	return { candidates, kind: 'searched', searched };
}
