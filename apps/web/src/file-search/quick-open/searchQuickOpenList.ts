import {
	filePathKey,
	type FileError,
	type FilePathRules,
	type FileResource,
} from '../../file-session';
import type { FuzzyQuery } from '../model';
import { QUICK_OPEN_MAXIMUM_FILES } from './quick-open-picks';
import type { QuickOpenListTarget } from './QuickOpenFileLists';

/** What the file search answered: its files, as it found them. */
export interface QuickOpenSearched {
	readonly failure: FileError | null;
	/** More files matched than it found. */
	readonly limitHit: boolean;
	readonly resources: readonly FileResource[];
	/** The list stopped at its bound, so some files are missing from it. */
	readonly truncated: boolean;
}

/**
 * VS Code's file search for Quick Open: a query of several words searches its first word, and
 * again with every word when that one hit the limit, as the scorer then needs every word.
 */
export async function searchQuickOpenList(
	target: QuickOpenListTarget,
	query: FuzzyQuery,
	rules: FilePathRules,
	signal: AbortSignal,
): Promise<QuickOpenSearched> {
	const several = query.values.length > 1;
	const pattern = several ? (query.values[0]?.original ?? query.original) : query.original;
	const first = await target.list.find(pattern, QUICK_OPEN_MAXIMUM_FILES, signal);
	if (first.kind === 'error') {
		return { failure: first.error, limitHit: false, resources: [], truncated: false };
	}
	const found = new Map<string, FileResource>();
	const add = (paths: readonly { readonly path: string }[]): void => {
		for (const { path } of paths) {
			const key = filePathKey(path, rules);
			if (!found.has(key)) found.set(key, { key, path });
		}
	};
	add(first.value.results);
	let { limitHit, truncated } = first.value;
	if (limitHit && several) {
		const whole = await target.list.find(query.original, QUICK_OPEN_MAXIMUM_FILES, signal);
		if (whole.kind === 'error') {
			return { failure: whole.error, limitHit, resources: [], truncated };
		}
		add(whole.value.results);
		({ limitHit } = whole.value);
		truncated ||= whole.value.truncated;
	}
	return { failure: null, limitHit, resources: [...found.values()], truncated };
}
