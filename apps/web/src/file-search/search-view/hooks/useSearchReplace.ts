import {
	createTypedActionRuntime,
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionInputValidation,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileSearchMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import {
	FILE_SEARCH_ACTION_IDS,
	type FileSearchActionCatalog,
	type FileSearchRowInput,
} from '../../../file-search-actions';
import type { VirtualTreeModel } from '../../../virtual-tree';
import type { TextSearchReplacement } from '../../model';
import type {
	FileTextSearch,
	TextSearchGroup,
	TextSearchReplaceOutcome,
	TextSearchReplaceTarget,
	TextSearchState,
} from '../../text-search';
import type { SearchTreeItem } from '../types/search-tree-item';
import type { SearchViewNotifications, SearchViewQuestions } from '../types/search-view-ports';
import { searchReplaceState } from '../utils/searchReplaceState';
import { searchTreeKey } from '../utils/searchTreeKey';

const CATEGORY = { id: 'search', title: workbenchMessages.actionCategorySearch };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const DISABLED: ActionAvailability = { kind: 'disabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const GONE: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };
const EXECUTION = {
	concurrency: 'parallel',
	concurrencyKey: () => 'file-search.replace',
	mode: 'foreground',
} as const;

const rowInput: ActionInputValidation<FileSearchRowInput> = {
	name: 'file-search-row',
	parse: (input) => {
		if (input === undefined) return { data: undefined, success: true };
		if (
			typeof input === 'object' &&
			input !== null &&
			'row' in input &&
			typeof input.row === 'string'
		) {
			return { data: { row: input.row }, success: true };
		}
		return { code: 'expected-row', success: false };
	},
};

type RowKind = Exclude<SearchTreeItem['kind'], 'input'>;

/** The command each kind of row replaces with, VS Code's Replace or Replace All. */
const ROW_ACTIONS = {
	file: FILE_SEARCH_ACTION_IDS.replaceAllInFile,
	group: FILE_SEARCH_ACTION_IDS.replaceAllInFolder,
	match: FILE_SEARCH_ACTION_IDS.replace,
} as const satisfies Record<RowKind, string>;

/** One row of the results in the tree's order, and the rows above it that hold it. */
interface OrderedRow {
	readonly item: Exclude<SearchTreeItem, { readonly kind: 'input' }>;
	readonly key: string;
	readonly within: readonly string[];
}

/** The results' rows in the tree's order, collapsed ones' too: folders only for more than one. */
function* treeOrder(groups: readonly TextSearchGroup[]): Generator<OrderedRow> {
	const grouped = groups.length !== 1;
	for (const group of groups) {
		const groupItem = { group, kind: 'group' } as const;
		const groupKey = searchTreeKey(groupItem);
		if (grouped) yield { item: groupItem, key: groupKey, within: [] };
		const outer = grouped ? [groupKey] : [];
		for (const file of group.files) {
			const fileItem = { file, kind: 'file' } as const;
			const fileKey = searchTreeKey(fileItem);
			yield { item: fileItem, key: fileKey, within: outer };
			const inner = [...outer, fileKey];
			for (const match of file.matches) {
				const matchItem = { file, kind: 'match', match } as const;
				yield { item: matchItem, key: searchTreeKey(matchItem), within: inner };
			}
		}
	}
}

/**
 * Where the focus goes once a replace removed its rows: a folder or a file by its key, or a match by
 * its place among its file's matches the replace keeps, since the replacements move the rest.
 */
type NextFocus =
	| { readonly key: string; readonly kind: 'row' }
	| { readonly file: string; readonly index: number; readonly kind: 'match' };

/**
 * VS Code's `getElementToFocusAfterRemoved`: the next row of the same kind as `from` that the
 * replace leaves, past collapsed rows too.
 */
function nextFocus(
	rows: readonly OrderedRow[],
	from: OrderedRow,
	covered: (row: OrderedRow) => boolean,
): NextFocus | null {
	const kept = new Map<string, number>();
	let passed = false;
	for (const row of rows) {
		const { item } = row;
		const left = !covered(row);
		let index = 0;
		if (item.kind === 'match' && left) {
			index = kept.get(item.file.key) ?? 0;
			kept.set(item.file.key, index + 1);
		}
		if (row.key === from.key) {
			passed = true;
			continue;
		}
		if (!passed || !left || item.kind !== from.item.kind) continue;
		return item.kind === 'match'
			? { file: item.file.key, index, kind: 'match' }
			: { key: row.key, kind: 'row' };
	}
	return null;
}

/** The row `next` names among the results a replace left, else VS Code's last row of the kind. */
function focusAfter(
	groups: readonly TextSearchGroup[],
	next: NextFocus | null,
	kind: RowKind,
): OrderedRow | null {
	let last: OrderedRow | null = null;
	let fileIndex = 0;
	for (const row of treeOrder(groups)) {
		const { item } = row;
		if (item.kind === 'file') fileIndex = 0;
		if (next?.kind === 'row' && row.key === next.key) return row;
		if (next?.kind === 'match' && item.kind === 'match' && item.file.key === next.file) {
			if (fileIndex === next.index) return row;
			fileIndex += 1;
		}
		if (item.kind === kind) last = row;
	}
	return last;
}

/** What replacing the rows of `keys` replaces: a file whole that it or its folder names. */
function replaceTargets(rows: readonly OrderedRow[], keys: ReadonlySet<string>) {
	const targets: TextSearchReplaceTarget[] = [];
	for (const row of rows) {
		const { item } = row;
		if (item.kind !== 'file') continue;
		if (keys.has(row.key) || row.within.some((key) => keys.has(key))) {
			targets.push({ file: item.file, rows: null });
			continue;
		}
		const chosen = item.file.matches.filter((match) =>
			keys.has(searchTreeKey({ file: item.file, kind: 'match', match })),
		);
		if (chosen.length > 0) targets.push({ file: item.file, rows: chosen });
	}
	return targets;
}

interface SearchReplaceOptions {
	readonly actionRuntime: ActionRuntime;
	/** The scope the view's own scope nests in. */
	readonly actionScope: ActionScope;
	readonly model: VirtualTreeModel<string, SearchTreeItem> | null;
	readonly notifications: SearchViewNotifications;
	/** Opens the row a replace moved to as a preview that leaves the keys in the results. */
	readonly open: (item: SearchTreeItem) => void;
	readonly questions: SearchViewQuestions;
	readonly search: FileTextSearch | null;
	/** Brings the rows to the results at once and settles once they show them. */
	readonly showGroups: (groups: readonly TextSearchGroup[]) => Promise<void>;
	readonly state: TextSearchState | null;
	readonly treeReference: React.RefObject<HTMLDivElement | null>;
}

interface SearchReplace {
	/** Whether VS Code's replace is active: the replace box shows over results. */
	readonly active: boolean;
	/** What the match rows show replaces them: while replace is active with text in the box. */
	readonly replacement: TextSearchReplacement | null;
	/** Replace All, as its button runs it. */
	readonly replaceAll: () => void;
	/** Whether Replace All can run now: replace is active and no replace runs. */
	readonly replaceAllEnabled: boolean;
	/** A row's inline button, which replaces in the row with `key` or in the selection holding it. */
	readonly replaceRow: (key: string, kind: RowKind) => void;
	/** The view's own Action scope, where its results' keys resolve. */
	readonly scope: ActionScope;
}

/**
 * VS Code's Search replace commands, registered in the view's own scope while it shows: Replace All
 * asks before it replaces every result, as VS Code's confirmation does, and a row's Replace or
 * Replace All replaces in the selection when the row is part of a larger one, else in the row, then
 * focuses and selects the next row of its kind, opening a match or a file as VS Code does. Files that
 * changed since the search, or could not be written, are named in a notification.
 */
export function useSearchReplace({
	actionRuntime,
	actionScope,
	model,
	notifications,
	open,
	questions,
	search,
	showGroups,
	state,
	treeReference,
}: SearchReplaceOptions): SearchReplace {
	const intl = useOrchbeeIntl();
	const scope = React.useMemo(
		() => actionRuntime.createScope('file-search', actionScope),
		[actionRuntime, actionScope],
	);
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<FileSearchActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	const { active, replacement } = searchReplaceState(search, state);
	const replaceAllEnabled = active && state?.replacing === false;
	const current = useMemoizedFn(() => ({ active, model, search, state }));
	const report = useMemoizedFn((outcome: TextSearchReplaceOutcome) => {
		if (outcome.changed.length > 0) {
			void notifications.notify({
				message: intl.formatMessage(fileSearchMessages.viewReplaceChanged, {
					names: outcome.changed.join(', '),
				}),
				severity: 'warning',
			});
		}
		if (outcome.failed.length > 0) {
			void notifications.notify({
				message: intl.formatMessage(fileSearchMessages.viewReplaceFailed, {
					names: outcome.failed.map(({ path }) => path).join(', '),
				}),
				severity: 'error',
			});
		}
	});
	const replaceAllNow = useMemoizedFn(
		async (signal: AbortSignal, commit: () => void): Promise<ActionResult<void>> => {
			const now = current();
			if (!now.active || now.search === null || now.state === null) return GONE;
			const { fileCount, replace, resultCount } = now.state;
			const values = { files: fileCount, occurrences: resultCount, replacement: replace.pattern };
			const answer = await questions.ask(
				{
					answers: [intl.formatMessage(fileSearchMessages.viewReplace)],
					cancel: intl.formatMessage(fileSearchMessages.viewQuestionCancel),
					detail: '',
					message: intl.formatMessage(
						replace.pattern === ''
							? fileSearchMessages.viewReplaceAllQuestion
							: fileSearchMessages.viewReplaceAllQuestionWith,
						values,
					),
				},
				signal,
			);
			if (answer !== 0) return { kind: 'cancelled' };
			commit();
			const outcome = await now.search.replace(
				'all',
				intl.formatMessage(fileSearchMessages.undoLabel),
			);
			if (outcome === null) return { kind: 'unchanged' };
			report(outcome);
			return { kind: 'completed' };
		},
	);
	const replaceRowNow = useMemoizedFn(
		async (input: FileSearchRowInput, commit: () => void): Promise<ActionResult<void>> => {
			const now = current();
			if (!now.active || now.model === null || now.search === null || now.state === null) {
				return GONE;
			}
			const { model: tree, search: replacer, state: before } = now;
			const key = input === undefined ? tree.focus : input.row;
			const rows = [...treeOrder(before.groups)];
			const row = rows.find((each) => each.key === key);
			if (row === undefined) return GONE;
			// VS Code's `getElementsToOperateOn`: the selection when it holds this row and more.
			const { selection } = tree;
			const keys = new Set(selection.size > 1 && selection.has(row.key) ? selection : [row.key]);
			const covered = (each: OrderedRow): boolean =>
				keys.has(each.key) || each.within.some((within) => keys.has(within));
			const focused = rows.find((each) => each.key === tree.focus);
			const from = focused !== undefined && covered(focused) ? focused : row;
			const next = nextFocus(rows, from, covered);
			commit();
			const outcome = await replacer.replace(
				replaceTargets(rows, keys),
				intl.formatMessage(fileSearchMessages.undoLabel),
			);
			if (outcome === null) return { kind: 'unchanged' };
			report(outcome);
			const after = replacer.state;
			// A search that started meanwhile has its own rows, and its own focus.
			if (after.serial !== before.serial) return { kind: 'completed' };
			await showGroups(after.groups);
			const target = focusAfter(after.groups, next, from.item.kind);
			if (target !== null) {
				// VS Code's walk expands the rows it passes, so a collapsed row's children load first.
				for (const within of target.within) await tree.expand(within);
				tree.reveal(target.key);
				tree.setFocus(target.key);
				tree.setAnchor(target.key);
				tree.setSelection([target.key]);
				open(target.item);
			}
			treeReference.current?.focus({ preventScroll: true });
			return { kind: 'completed' };
		},
	);
	React.useEffect(() => {
		/** A row command's availability: replace active, and its row of the command's kind. */
		const rowAvailability =
			(kind: RowKind) =>
			(_context: unknown, input: FileSearchRowInput): ActionAvailability => {
				const now = current();
				if (!now.active || now.model === null) return HIDDEN;
				const key = input === undefined ? now.model.focus : input.row;
				const index = key === null ? -1 : now.model.indexOf(key);
				if (index < 0 || now.model.rowAt(index).element.kind !== kind) return HIDDEN;
				return now.state?.replacing === true ? DISABLED : ENABLED;
			};
		const rowAction = (kind: RowKind) =>
			typedRuntime.register(
				scope,
				defineAction({
					category: CATEGORY,
					execution: EXECUTION,
					getAvailability: rowAvailability(kind),
					getDiscoveryAvailability: () => HIDDEN,
					handler: {
						execute: (context, input) => replaceRowNow(input, () => context.markCommitted()),
					},
					id: ROW_ACTIONS[kind],
					input: rowInput,
					title:
						kind === 'match' ? fileSearchMessages.viewReplace : fileSearchMessages.viewReplaceAll,
				}),
			);
		const registrations = [
			typedRuntime.register(
				scope,
				defineAction({
					category: CATEGORY,
					execution: EXECUTION,
					getAvailability: () => {
						const now = current();
						if (!now.active) return HIDDEN;
						return now.state?.replacing === true ? DISABLED : ENABLED;
					},
					getDiscoveryAvailability: () => HIDDEN,
					handler: {
						execute: (context) => replaceAllNow(context.signal, () => context.markCommitted()),
					},
					id: FILE_SEARCH_ACTION_IDS.replaceAll,
					input: noActionInput,
					title: fileSearchMessages.viewReplaceAll,
				}),
			),
			rowAction('match'),
			rowAction('file'),
			rowAction('group'),
		];
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [current, replaceAllNow, replaceRowNow, scope, typedRuntime]);
	const replaceAll = useMemoizedFn(() => {
		typedRuntime.execute(FILE_SEARCH_ACTION_IDS.replaceAll, undefined, {
			scope,
			source: 'button',
		});
	});
	const replaceRow = useMemoizedFn((key: string, kind: RowKind) => {
		typedRuntime.execute(ROW_ACTIONS[kind], { row: key }, { scope, source: 'button' });
	});
	return { active, replaceAll, replaceAllEnabled, replacement, replaceRow, scope };
}
