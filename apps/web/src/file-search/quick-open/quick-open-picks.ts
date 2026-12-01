import { filePathName, type FilePathRules, type FileResource } from '../../file-session';
import {
	describeFileFolder,
	scoreFuzzyItem,
	topItems,
	type FuzzyItem,
	type FuzzyItemComparer,
	type FuzzyItemScore,
	type FuzzyQuery,
	type FuzzyRange,
} from '../model';

/** VS Code's `MAX_RESULTS`: the file results Quick Open shows at most. */
export const QUICK_OPEN_MAXIMUM_FILES = 512;

/** The button on a recently opened file, VS Code's Remove from Recently Opened. */
export const QUICK_OPEN_REMOVE_BUTTON = 'remove';

/**
 * Where a file Quick Open lists came from: its history, the file search, or a path typed in the
 * field. A history entry and a typed path may lie outside the root, so they open with a grant.
 */
type QuickOpenSource = 'file' | 'history' | 'typed';

/** What choosing a row of Quick Open opens. */
export interface QuickOpenValue {
	readonly resource: FileResource;
	readonly source: QuickOpenSource;
}

interface QuickOpenHighlights {
	readonly description?: readonly FuzzyRange[] | undefined;
	readonly label?: readonly FuzzyRange[] | undefined;
}

/** One row of Quick Open, as the Workbench's quick pick takes it. */
export type QuickOpenEntry =
	| {
			readonly accessibleName?: string | undefined;
			readonly buttons?:
				| readonly {
						readonly hoverIcon?: 'close' | undefined;
						readonly icon: 'close' | 'unsaved';
						readonly id: string;
						readonly label: string;
				  }[]
				| undefined;
			readonly description?: string | undefined;
			readonly highlights?: QuickOpenHighlights | undefined;
			readonly icon?: { readonly kind: 'file'; readonly name: string; readonly path: string };
			readonly id: string;
			readonly kind: 'item';
			readonly label: string;
			readonly value: QuickOpenValue;
	  }
	| { readonly kind: 'separator'; readonly label?: string | undefined };

/** The rows Quick Open shows for one text, as the Workbench's quick pick takes them. */
export interface QuickOpenUpdate {
	readonly busy?: boolean | undefined;
	readonly empty?: string | undefined;
	readonly entries: readonly QuickOpenEntry[];
	readonly keepActive?: boolean | undefined;
}

/** One file Quick Open shows, before it becomes a row. */
export interface QuickOpenPick {
	readonly description: string;
	readonly highlights: QuickOpenHighlights | undefined;
	readonly label: string;
	readonly resource: FileResource;
	readonly source: QuickOpenSource;
}

/** What the picks of one text are scored and described under. */
export interface QuickOpenPickContext {
	readonly comparer: FuzzyItemComparer;
	/** The root the descriptions are relative to; null while there is none. */
	readonly root: string | null;
	readonly rules: FilePathRules;
}

/** The separators' labels, the history button's name and an unsaved file's, in the person's language. */
export interface QuickOpenRowTexts {
	readonly fileResults: string;
	readonly recentlyOpened: string;
	readonly removeFromHistory: string;
	readonly unsaved: (name: string) => string;
}

interface ScoredPick {
	readonly description: string;
	readonly item: FuzzyItem;
	readonly resource: FileResource;
	readonly score: FuzzyItemScore;
	readonly source: QuickOpenSource;
}

/** A whole label and description, highlighted as VS Code highlights a path typed whole. */
function wholeHighlights(label: string, description: string): QuickOpenHighlights {
	return {
		description: description === '' ? undefined : [[0, description.length]],
		label: [[0, label.length]],
	};
}

function scoredPick(
	resource: FileResource,
	source: QuickOpenSource,
	query: FuzzyQuery,
	allowNonContiguous: boolean,
	labelOnly: boolean,
	{ root, rules }: QuickOpenPickContext,
): ScoredPick {
	const description = describeFileFolder(resource.path, root, rules);
	const item = {
		description: labelOnly ? '' : description,
		label: filePathName(resource.path, rules),
		path: resource.path,
	};
	return {
		description,
		item,
		resource,
		score: scoreFuzzyItem(item, query, allowNonContiguous, rules),
		source,
	};
}

function pickOf({ description, item, resource, score, source }: ScoredPick): QuickOpenPick {
	return {
		description,
		highlights: { description: score.descriptionMatches, label: score.labelMatches },
		label: item.label,
		resource,
		source,
	};
}

/**
 * VS Code's editor history picks: every recently opened file for an empty query, in the order they
 * were opened and without highlights; otherwise those the query matches contiguously, on the name
 * alone unless the query holds a path separator, best first.
 */
export function matchQuickOpenHistory(
	entries: readonly FileResource[],
	query: FuzzyQuery,
	context: QuickOpenPickContext,
): QuickOpenPick[] {
	const { rules, root } = context;
	if (query.normalized === '') {
		return entries.map((resource) => ({
			description: describeFileFolder(resource.path, root, rules),
			highlights: undefined,
			label: filePathName(resource.path, rules),
			resource,
			source: 'history',
		}));
	}
	const labelOnly = !query.containsPathSeparator;
	const scored = entries
		.map((resource) => scoredPick(resource, 'history', query, false, labelOnly, context))
		.filter(({ score }) => score.score > 0);
	scored.sort((one, other) =>
		context.comparer.compare(one.item, one.score, other.item, other.score, query),
	);
	return scored.map(pickOf);
}

/**
 * VS Code's file picks: the best 512 of the files found and the paths typed, by the score the query
 * gives each one's name and folder, without the files nothing in the query matches. A path typed
 * below or past the root stays when the query does not match it, wholly highlighted, as a path
 * typed whole does.
 */
export function rankQuickOpenFiles(
	files: readonly { readonly resource: FileResource; readonly source: 'file' | 'typed' }[],
	query: FuzzyQuery,
	context: QuickOpenPickContext,
): QuickOpenPick[] {
	const scored = files.map(({ resource, source }) =>
		scoredPick(resource, source, query, true, false, context),
	);
	const best = topItems(
		scored,
		(one, other) => context.comparer.compare(one.item, one.score, other.item, other.score, query),
		QUICK_OPEN_MAXIMUM_FILES,
	);
	return best.flatMap((each) => {
		if (each.score.score > 0) return [pickOf(each)];
		if (each.source !== 'typed') return [];
		return [{ ...pickOf(each), highlights: wholeHighlights(each.item.label, each.description) }];
	});
}

/** A path typed whole, VS Code's absolute path pick: the only file result, wholly highlighted. */
export function typedQuickOpenPick(
	resource: FileResource,
	{ root, rules }: Pick<QuickOpenPickContext, 'root' | 'rules'>,
): QuickOpenPick {
	const description = describeFileFolder(resource.path, root, rules);
	const label = filePathName(resource.path, rules);
	return {
		description,
		highlights: wholeHighlights(label, description),
		label,
		resource,
		source: 'typed',
	};
}

/** A row's identity, which the list's element identities hold, so it holds no white space. */
function rowId(key: string): string {
	return key.replaceAll(/[%\s]/gu, (unit) => `%${unit.codePointAt(0)?.toString(16) ?? ''};`);
}

function entryOf(pick: QuickOpenPick, texts: QuickOpenRowTexts, unsaved: boolean): QuickOpenEntry {
	const button = { id: QUICK_OPEN_REMOVE_BUTTON, label: texts.removeFromHistory };
	const name = pick.description === '' ? pick.label : `${pick.label} ${pick.description}`;
	return {
		accessibleName: unsaved ? texts.unsaved(name) : undefined,
		buttons:
			pick.source === 'history'
				? [
						unsaved
							? { ...button, hoverIcon: 'close', icon: 'unsaved' }
							: { ...button, icon: 'close' },
					]
				: undefined,
		description: pick.description === '' ? undefined : pick.description,
		highlights: pick.highlights,
		icon: { kind: 'file', name: pick.label, path: pick.resource.path },
		id: rowId(pick.resource.key),
		kind: 'item',
		label: pick.label,
		value: { resource: pick.resource, source: pick.source },
	};
}

/**
 * The rows of Quick Open: the recently opened files under their separator, each with its button,
 * then the file results under theirs, as VS Code lists them. A file whose tab has unsaved edits says
 * so, with a dot in place of its button's cross.
 */
export function quickOpenEntries(
	history: readonly QuickOpenPick[],
	files: readonly QuickOpenPick[],
	texts: QuickOpenRowTexts,
	unsaved: (resource: FileResource) => boolean,
): QuickOpenEntry[] {
	const entries: QuickOpenEntry[] = [];
	if (history.length > 0) {
		entries.push({ kind: 'separator', label: texts.recentlyOpened });
		for (const pick of history) entries.push(entryOf(pick, texts, unsaved(pick.resource)));
	}
	if (files.length > 0) {
		entries.push({ kind: 'separator', label: texts.fileResults });
		for (const pick of files) entries.push(entryOf(pick, texts, unsaved(pick.resource)));
	}
	return entries;
}
