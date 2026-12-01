import { filePathName, type FilePathRules } from '../../file-session';
import { describeFileFolder, type FuzzyRange } from '../model';
import {
	textSearchRange,
	textSearchRowId,
	type TextSearchFileResult,
	type TextSearchMatchRow,
} from '../text-search';
import type { QuickOpenButton, QuickOpenEntry } from './quick-open-rows';
import { quickOpenRowId } from './quickOpenRowId';

/** VS Code's `MAX_FILES_SHOWN`: the files quick search shows at most. */
export const QUICK_SEARCH_MAXIMUM_FILES = 30;
/** VS Code's `MAX_RESULTS_PER_FILE`: the matches it shows of each at most. */
const MAXIMUM_MATCHES = 10;
/** The most characters of a match's text its row shows. */
const MAXIMUM_PREVIEW = 999;

/** The button on a file quick search found, VS Code's Open File. */
export const QUICK_SEARCH_OPEN_BUTTON = 'open-file';

/** The button at the field's end and on each match, VS Code's Open in Search View. */
export const QUICK_SEARCH_VIEW_BUTTON = 'open-in-search-view';

/** The rows' copy, in the person's language. */
export interface QuickSearchRowTexts {
	readonly match: (line: number, column: number, text: string) => string;
	readonly more: string;
	readonly moreFiles: string;
	readonly openFile: string;
	readonly openInSearchView: string;
}

interface QuickSearchEntriesOptions {
	/** The most files to show, past which a row goes on in the Search view. */
	readonly limit: number;
	/** The root the folders are told relative to; null while there is none. */
	readonly root: string | null;
	readonly rules: FilePathRules;
	readonly texts: QuickSearchRowTexts;
}

/** A match's text as its row shows it, without the white space around it, and where it matched. */
function previewOf({ preview }: TextSearchMatchRow): {
	readonly label: string;
	readonly matched: FuzzyRange;
} {
	const { after, before, inside } = preview;
	const text = before + inside + after;
	const label = text.trim().slice(0, MAXIMUM_PREVIEW);
	const cut = text.length - text.trimStart().length;
	const place = (offset: number): number => Math.min(Math.max(offset - cut, 0), label.length);
	return { label, matched: [place(before.length), place(before.length + inside.length)] };
}

function moreEntry(id: string, label: string, file: string, row: string | null): QuickOpenEntry {
	return {
		icon: { kind: 'product', name: 'ellipsis' },
		id: quickOpenRowId(id),
		kind: 'item',
		label,
		value: { at: { file, row }, kind: 'more' },
	};
}

/**
 * The rows of the files quick search found, in their order, as VS Code lists them: each file's name
 * and folder with its button, above its first matches. A file with more has a row that goes on with
 * them in the Search view, and past the most files a row goes on with the next.
 */
export function quickSearchEntries(
	files: readonly TextSearchFileResult[],
	{ limit, root, rules, texts }: QuickSearchEntriesOptions,
): QuickOpenEntry[] {
	const openFile: QuickOpenButton = {
		icon: 'go-to-file',
		id: QUICK_SEARCH_OPEN_BUTTON,
		label: texts.openFile,
	};
	const openInSearchView: QuickOpenButton = {
		icon: 'search',
		id: QUICK_SEARCH_VIEW_BUTTON,
		label: texts.openInSearchView,
	};
	const entries: QuickOpenEntry[] = [];
	for (const { key, matches, path } of files.slice(0, limit)) {
		const resource = { key, path };
		const folder = describeFileFolder(path, root, rules);
		entries.push({
			actions: {
				buttons: [openFile],
				id: quickOpenRowId(`file:${key}`),
				value: { at: { file: key, row: null }, kind: 'found', range: null, resource },
			},
			description: folder === '' ? undefined : folder,
			kind: 'separator',
			label: filePathName(path, rules),
		});
		for (const match of matches.slice(0, MAXIMUM_MATCHES)) {
			const { label, matched } = previewOf(match);
			const range = textSearchRange(match);
			entries.push({
				accessibleName: texts.match(range.startLineNumber, range.startColumn, label),
				buttons: [openInSearchView],
				highlights: { label: [matched] },
				id: quickOpenRowId(`match:${match.key}:${key}`),
				kind: 'item',
				label,
				value: { at: { file: key, row: textSearchRowId(match) }, kind: 'found', range, resource },
			});
		}
		const next = matches[MAXIMUM_MATCHES];
		if (next !== undefined) {
			entries.push(moreEntry(`more:${key}`, texts.more, key, textSearchRowId(next)));
		}
	}
	const nextFile = files[limit];
	if (nextFile !== undefined) {
		entries.push({ kind: 'separator' });
		entries.push(moreEntry('more-files', texts.moreFiles, nextFile.key, null));
	}
	return entries;
}
