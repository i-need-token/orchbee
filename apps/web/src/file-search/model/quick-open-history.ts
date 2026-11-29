import {
	filePathKey,
	isFilePathWithin,
	type FilePathRules,
	type FileResource,
} from '../../file-session';

/** The files a Workspace's history keeps, as VS Code's editor history keeps 200. */
export const QUICK_OPEN_HISTORY_LIMIT = 200;
/** The roots whose files a history keeps put away, as VS Code keeps 20 folders'. */
export const QUICK_OPEN_PUT_AWAY_LIMIT = 20;

/**
 * The files of a history a root move put away, under the root they were opened below. They keep
 * their paths alone, and get their keys again as they come back, under the machine's rules then.
 */
interface QuickOpenPutAway {
	readonly entries: readonly string[];
	readonly root: string;
}

/** One Workspace's Quick Open history: the files it lists as recently opened. */
export interface QuickOpenHistory {
	/** The most recently opened first. */
	readonly entries: readonly FileResource[];
	/** The most recently put away first. */
	readonly putAway: readonly QuickOpenPutAway[];
	/** The root the history last followed; null before it first followed one. */
	readonly scope: string | null;
}

export const EMPTY_QUICK_OPEN_HISTORY: QuickOpenHistory = Object.freeze({
	entries: Object.freeze([]),
	putAway: Object.freeze([]),
	scope: null,
});

/** Each file once, where it comes first. */
function distinct(entries: readonly FileResource[]): FileResource[] {
	const seen = new Set<string>();
	return entries.filter(({ key }) => {
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/** A file shown in the Workspace's overlay, which becomes its history's most recent. */
export function recordQuickOpenHistory(
	history: QuickOpenHistory,
	resource: FileResource,
): QuickOpenHistory {
	if (history.entries[0]?.key === resource.key) return history;
	const entries = distinct([{ key: resource.key, path: resource.path }, ...history.entries]);
	return { ...history, entries: entries.slice(0, QUICK_OPEN_HISTORY_LIMIT) };
}

/** VS Code's Remove from Recently Opened. */
export function removeQuickOpenHistory(history: QuickOpenHistory, key: string): QuickOpenHistory {
	const entries = history.entries.filter((entry) => entry.key !== key);
	return entries.length === history.entries.length ? history : { ...history, entries };
}

/**
 * The history for Quick Open shown under `root`. While the root moves within the root the history
 * last followed, nothing changes; the root reached before stays the one it follows, so returning
 * there changes nothing either. A root that holds the one followed becomes the followed one. A root
 * that neither holds it nor lies within it puts away the files below the one followed, as VS Code
 * puts a replaced folder's files away, replacing what it last put away there. A followed root that
 * holds one put away brings its files back first, as VS Code does when that folder returns.
 */
export function scopeQuickOpenHistory(
	history: QuickOpenHistory,
	root: string,
	rules: FilePathRules,
): QuickOpenHistory {
	const { scope } = history;
	if (scope !== null && isFilePathWithin(root, scope, rules)) return history;
	let { entries, putAway } = history;
	if (scope !== null && !isFilePathWithin(scope, root, rules)) {
		const below = entries.filter(({ path }) => isFilePathWithin(path, scope, rules));
		entries = entries.filter(({ path }) => !isFilePathWithin(path, scope, rules));
		const scopeKey = filePathKey(scope, rules);
		const others = putAway.filter((each) => filePathKey(each.root, rules) !== scopeKey);
		putAway = (
			below.length === 0
				? others
				: [{ entries: below.map(({ path }) => path), root: scope }, ...others]
		).slice(0, QUICK_OPEN_PUT_AWAY_LIMIT);
	}
	const back = putAway.filter((each) => isFilePathWithin(each.root, root, rules));
	if (back.length > 0) {
		putAway = putAway.filter((each) => !isFilePathWithin(each.root, root, rules));
		const returned = back.flatMap((each) =>
			each.entries.map((path) => ({ key: filePathKey(path, rules), path })),
		);
		entries = distinct([...returned, ...entries]).slice(0, QUICK_OPEN_HISTORY_LIMIT);
	}
	return { entries, putAway, scope: root };
}
