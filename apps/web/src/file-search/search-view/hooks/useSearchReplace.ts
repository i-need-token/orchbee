import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileSearchMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import { FILE_SEARCH_ACTION_IDS, type FileSearchRowInput } from '../../../file-search-actions';
import type { VirtualTreeModel } from '../../../virtual-tree';
import type { TextSearchReplacement } from '../../model';
import type { FileTextSearch, TextSearchReplaceOutcome, TextSearchState } from '../../text-search';
import type { SearchTreeItem, SearchTreeRow } from '../types/search-tree-item';
import type { SearchViewNotifications, SearchViewQuestions } from '../types/search-view-ports';
import { focusSearchRow, searchFocusAfter, searchNextFocus } from '../utils/search-row-focus';
import { searchCommandRow } from '../utils/searchCommandRow';
import { searchOperatedKeys } from '../utils/searchOperatedKeys';
import { searchReplaceState } from '../utils/searchReplaceState';
import { searchRowInput } from '../utils/search-row-input';
import { searchRowTargets } from '../utils/searchRowTargets';
import type { SearchOrderedRow } from '../utils/searchTreeOrder';
import type { SearchActions } from './useSearchActions';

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

type RowKind = SearchTreeRow['kind'];

/** The command each kind of row replaces with, VS Code's Replace or Replace All. */
const ROW_ACTIONS = {
	file: FILE_SEARCH_ACTION_IDS.replaceAllInFile,
	folder: FILE_SEARCH_ACTION_IDS.replaceAllInFolder,
	match: FILE_SEARCH_ACTION_IDS.replace,
} as const satisfies Record<RowKind, string>;

interface SearchReplaceOptions {
	readonly actions: SearchActions;
	readonly model: VirtualTreeModel<string, SearchTreeItem> | null;
	readonly notifications: SearchViewNotifications;
	/** Opens the row a replace moved to as a preview that leaves the keys in the results. */
	readonly open: (item: SearchTreeItem) => void;
	readonly questions: SearchViewQuestions;
	/** The results' rows in the tree's order as they are now. */
	readonly resultRows: () => readonly SearchOrderedRow[];
	readonly search: FileTextSearch | null;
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
}

/**
 * VS Code's Search replace commands, registered in the view's own scope while it shows: Replace All
 * asks before it replaces every result, as VS Code's confirmation does, and a row's Replace or
 * Replace All replaces in the selection when the row is part of a larger one, else in the row, then
 * focuses and selects the next row of its kind, opening a match or a file as VS Code does. Files that
 * changed since the search, or could not be written, are named in a notification.
 */
export function useSearchReplace({
	actions,
	model,
	notifications,
	open,
	questions,
	resultRows,
	search,
	state,
	treeReference,
}: SearchReplaceOptions): SearchReplace {
	const intl = useOrchbeeIntl();
	const { runtime, scope } = actions;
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
			const rows = resultRows();
			const row = rows.find((each) => each.key === key);
			if (row === undefined) return GONE;
			const keys = searchOperatedKeys(tree, row.key);
			const covered = (each: SearchOrderedRow): boolean =>
				keys.has(each.key) || each.within.some((within) => keys.has(within));
			const focused = rows.find((each) => each.key === tree.focus);
			const from = focused !== undefined && covered(focused) ? focused : row;
			const next = searchNextFocus(rows, from, covered);
			commit();
			const outcome = await replacer.replace(
				searchRowTargets(rows, keys),
				intl.formatMessage(fileSearchMessages.undoLabel),
			);
			if (outcome === null) return { kind: 'unchanged' };
			report(outcome);
			const after = replacer.state;
			// A search that started meanwhile has its own rows, and its own focus.
			if (after.serial !== before.serial) return { kind: 'completed' };
			const target = searchFocusAfter(tree, resultRows(), next, from.item.kind);
			if (target !== null) {
				await focusSearchRow(tree, target);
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
				if (!now.active) return HIDDEN;
				if (searchCommandRow(now.model, input)?.element.kind !== kind) return HIDDEN;
				return now.state?.replacing === true ? DISABLED : ENABLED;
			};
		const rowAction = (kind: RowKind) =>
			runtime.register(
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
					input: searchRowInput,
					title:
						kind === 'match' ? fileSearchMessages.viewReplace : fileSearchMessages.viewReplaceAll,
				}),
			);
		const registrations = [
			runtime.register(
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
			rowAction('folder'),
		];
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [current, replaceAllNow, replaceRowNow, scope, runtime]);
	const replaceAll = useMemoizedFn(() => {
		runtime.execute(FILE_SEARCH_ACTION_IDS.replaceAll, undefined, {
			scope,
			source: 'button',
		});
	});
	const replaceRow = useMemoizedFn((key: string, kind: RowKind) => {
		runtime.execute(ROW_ACTIONS[kind], { row: key }, { scope, source: 'button' });
	});
	return { active, replaceAll, replaceAllEnabled, replacement, replaceRow };
}
