import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionExecutionContext,
	type ActionInputValidation,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	fileOverlayMessages,
	sourceControlMessages,
	useOrchbeeIntl,
	workbenchMessages,
} from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';
import { useEffect, useMemo } from 'react';

import type {
	CodeEditorMultiDiffAction,
	CodeEditorMultiDiffHandle,
} from '../../../../../../../../../../../code-editor';
import { filePathName } from '../../../../../../../../../../../file-session';
import {
	FILE_OVERLAY_ACTION_IDS,
	FILE_OVERLAY_DIFF_ACTION_IDS,
} from '../../../../../../../../../../file-overlay-actions';
import type {
	FileChangeSide,
	FileTabChangeList,
	FileTabMultiDiff,
} from '../../../../../../../../../../file-tab-inputs';
import type { FileOverlayChange } from '../../../../../../../../../file-overlay-contract';
import {
	useFileOverlayHostChanges,
	useFileOverlayHostEditor,
	useFileOverlayHostWorkspaceId,
} from '../../../../../../../contexts/file-overlay-host-store';
import { MULTI_DIFF_ACTION_IDS } from '../constants/multi-diff-action-ids';
import { listedChanges } from '../utils/listedChanges';

const GIT_CATEGORY = { id: 'git', title: sourceControlMessages.actionCategory };

const VIEW_CATEGORY = {
	id: 'view',
	title: workbenchMessages.actionCategoryView,
};

const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

/** A listed file, by its path in the list. */
interface MultiDiffFileInput {
	readonly path: string;
}

const FILE_INPUT: ActionInputValidation<MultiDiffFileInput> = {
	name: 'MultiDiffFileInput',
	parse: (input) => {
		const path =
			typeof input === 'object' && input !== null && 'path' in input ? input.path : undefined;
		return typeof path === 'string'
			? { data: { path }, success: true }
			: { code: 'expected-multi-diff-file-input', success: false };
	},
};

interface MultiDiffFileCommand {
	readonly actionId: string;
	readonly icon: ProductIconName;
	/** VS Code's command. */
	readonly id: string;
	readonly label: typeof sourceControlMessages.stage;
}

/** The button VS Code's Git adds to a file of a multi-diff by the group it shows. */
const FILE_COMMANDS: Readonly<Record<FileTabMultiDiff['group'], MultiDiffFileCommand | null>> = {
	index: {
		actionId: MULTI_DIFF_ACTION_IDS.unstageFile,
		icon: 'remove',
		id: 'git.unstageFile',
		label: sourceControlMessages.unstage,
	},
	merge: null,
	workingTree: {
		actionId: MULTI_DIFF_ACTION_IDS.stageFile,
		icon: 'add',
		id: 'git.stageFile',
		label: sourceControlMessages.stage,
	},
};

/** What the shown multi-diff offers on its files. */
interface MultiDiffFileActions {
	/** The buttons of each file's header. */
	readonly actions: readonly CodeEditorMultiDiffAction[];
	/** Opens the diff of the file listed under a key in a tab of its own. */
	readonly openDiff: (key: string) => void;
}

/**
 * VS Code's Collapse All Diffs and Expand All Diffs, and Go to Next and Previous Change, for the shown
 * multi-diff, as Actions in the Workbench's scope while it shows, as VS Code offers them while a
 * multi-diff is the active editor: Collapse All Diffs until every file is collapsed, then Expand All
 * Diffs, which a list without files offers, as all its files count as collapsed. Returns the buttons
 * of each file's header: the group's Stage or Unstage Changes of VS Code's Git, then Open File, which
 * opens the file at the selection its diff has, as a preview with the keys. A commit's files open as
 * the commit has them, as VS Code opens the side the header names.
 */
export function useMultiDiffActions(
	handle: CodeEditorMultiDiffHandle | null,
	list: FileTabChangeList,
	tabId: string,
): MultiDiffFileActions {
	const intl = useOrchbeeIntl();
	const changes = useFileOverlayHostChanges();
	const workspaceId = useFileOverlayHostWorkspaceId();
	const { actionRuntime, actionScope, reportActionOutcome } = useFileOverlayHostEditor();
	const group = list.kind === 'multi-diff' ? list.group : null;
	const listed = useMemoizedFn((path: string): FileOverlayChange | null => {
		const found = changes === null ? null : listedChanges(changes, list);
		return found?.find((change) => change.resource.path === path) ?? null;
	});
	const stageFile = useMemoizedFn(
		(
			{ path }: MultiDiffFileInput,
			context: ActionExecutionContext,
		): Promise<ActionResult<void>> | ActionResult<void> => {
			const change = listed(path);
			if (changes === null || change === null || group === null) return UNCHANGED;
			if (group !== 'index') return changes.stage(change.resource, context);
			context.markCommitted();
			return changes.unstage(change.resource, context.signal);
		},
	);
	const command = group === null ? null : FILE_COMMANDS[group];
	useEffect(() => {
		if (command === null) return undefined;
		const registration = actionRuntime.register(
			actionScope,
			defineAction({
				category: GIT_CATEGORY,
				execution: {
					// VS Code runs a repository's operations one after another.
					concurrency: 'serialize',
					concurrencyKey: () => 'git',
					mode: 'foreground',
				},
				getAvailability: (_context, { path }) => (listed(path) === null ? HIDDEN : ENABLED),
				handler: { execute: (context, input) => stageFile(input, context) },
				// VS Code parity: git.stageFile and git.unstageFile.
				id: command.actionId,
				input: FILE_INPUT,
				title: command.label,
			}),
		);
		return () => registration.dispose();
	}, [actionRuntime, actionScope, command, listed, stageFile]);
	useEffect(() => {
		if (handle === null) return undefined;
		const register = (collapse: boolean) =>
			actionRuntime.register(
				actionScope,
				defineAction({
					category: VIEW_CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => 'multi-diff',
						mode: 'foreground',
					},
					getAvailability: () => (handle.allCollapsed() === collapse ? HIDDEN : ENABLED),
					handler: {
						execute: (context) => {
							context.markCommitted();
							if (collapse) handle.collapseAll();
							else handle.expandAll();
							return COMPLETED;
						},
					},
					// VS Code parity: multiDiffEditor.collapseAll and multiDiffEditor.expandAll.
					id: collapse ? MULTI_DIFF_ACTION_IDS.collapseAll : MULTI_DIFF_ACTION_IDS.expandAll,
					input: noActionInput,
					title: collapse
						? fileOverlayMessages.collapseAllDiffs
						: fileOverlayMessages.expandAllDiffs,
				}),
			);
		const registerChange = (direction: 'next' | 'previous') =>
			actionRuntime.register(
				actionScope,
				defineAction({
					category: VIEW_CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => 'multi-diff',
						mode: 'foreground',
					},
					getAvailability: () => ENABLED,
					handler: {
						execute: (context) => {
							context.markCommitted();
							handle.goToChange(direction);
							return COMPLETED;
						},
					},
					// VS Code parity: multiDiffEditor.goToNextChange and multiDiffEditor.goToPreviousChange.
					id:
						direction === 'next'
							? FILE_OVERLAY_DIFF_ACTION_IDS.goToNextChange
							: FILE_OVERLAY_DIFF_ACTION_IDS.goToPreviousChange,
					input: noActionInput,
					title:
						direction === 'next'
							? sourceControlMessages.goToNextChange
							: sourceControlMessages.goToPreviousChange,
				}),
			);
		const registrations = [
			register(true),
			register(false),
			registerChange('next'),
			registerChange('previous'),
		];
		// The list reports every change, scrolling too, so the Actions are told only when one turns.
		let collapsed = handle.allCollapsed();
		const unsubscribe = handle.subscribe(() => {
			const next = handle.allCollapsed();
			if (next === collapsed) return;
			collapsed = next;
			actionRuntime.notifyChanged();
		});
		return () => {
			unsubscribe();
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, handle]);
	const openDiff = useMemoizedFn((path: string) => {
		const change = listed(path);
		const place = changes?.place() ?? null;
		if (change === null || place === null) return;
		const { modified, original } = change;
		if (modified === null || original === null) return;
		const nameOf = ({ resource }: FileChangeSide): string =>
			filePathName(resource.path, place.rules);
		const input = {
			change: {
				kind: 'change',
				left: original,
				right: modified,
				title: intl.formatMessage(fileOverlayMessages.comparisonTitle, {
					modified: nameOf(modified),
					original: nameOf(original),
				}),
			},
			focus: true,
			from: tabId,
			preview: false,
			workspaceId,
		};
		const invocation = { scope: actionScope, source: 'button' } as const;
		reportActionOutcome('button', () =>
			actionRuntime.execute(FILE_OVERLAY_ACTION_IDS.openFile, input, invocation),
		);
	});
	const actions = useMemo((): readonly CodeEditorMultiDiffAction[] => {
		const invocation = { scope: actionScope, source: 'button' } as const;
		const openFile: CodeEditorMultiDiffAction = {
			icon: 'go-to-file',
			id: 'multiDiffEditor.goToFile',
			label: intl.formatMessage(fileOverlayMessages.openFile),
			run: (path, selection) => {
				const change = listed(path);
				if (change === null) return;
				const side = change.modified ?? change.original;
				const opened =
					group === null && side !== null
						? { change: { kind: 'change', left: null, right: side, title: change.name } }
						: { resource: change.resource };
				const input = {
					...opened,
					focus: true,
					from: tabId,
					preview: true,
					selection: selection ?? undefined,
					workspaceId,
				};
				reportActionOutcome('button', () =>
					actionRuntime.execute(FILE_OVERLAY_ACTION_IDS.openFile, input, invocation),
				);
			},
		};
		if (command === null) return [openFile];
		const { actionId, icon, id, label } = command;
		return [
			{
				icon,
				id,
				label: intl.formatMessage(label),
				// A failure says so on its own card.
				run: (path) => {
					actionRuntime.execute(actionId, { path }, invocation);
				},
			},
			openFile,
		];
	}, [
		actionRuntime,
		actionScope,
		command,
		group,
		intl,
		listed,
		reportActionOutcome,
		tabId,
		workspaceId,
	]);
	return { actions, openDiff };
}
