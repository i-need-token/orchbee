import {
	defineAction,
	type ActionAvailability,
	type ActionExecutionContext,
	type ActionInputValidation,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import { useEffect } from 'react';

import type { CodeEditorMergeConflicts } from '../../../../../../../../../../../../../code-editor';
import type { FileResource } from '../../../../../../../../../../../../../file-session';
import { FILE_OVERLAY_ACTION_IDS } from '../../../../../../../../../../../../file-overlay-actions';
import {
	useFileOverlayHostEditor,
	useFileOverlayHostWorkspaceId,
} from '../../../../../../../../../contexts/file-overlay-host-store';
import { MERGE_CONFLICT_ACTION_IDS } from '../../../utils/merge-conflict-action-ids';

/** An editor whose text has conflicts. */
interface FileTabMergeConflictsEditor {
	readonly mergeConflicts: CodeEditorMergeConflicts;
	readonly name: string;
	/** The file whose sides Compare Current Conflict shows; null where the text is no file's own. */
	readonly resource: FileResource | null;
	/** The tab whose text it is, from whose files Compare Current Conflict reads the sides. */
	readonly tabId: string;
	/** Whether the text takes edits, as accepting a side makes. */
	readonly writable: boolean;
}

type FileTabMergeConflictCommand = keyof typeof MERGE_CONFLICT_ACTION_IDS;

/** The line of the conflict a lens stands above; undefined for the conflict at the cursor. */
type FileTabMergeConflictInput = { readonly line: number } | undefined;

// VS Code parity: merge-conflict.accept.*, merge-conflict.compare, merge-conflict.next and previous.
const TITLES = {
	acceptAllBoth: codeEditorMessages.mergeConflictAcceptAllBoth,
	acceptAllCurrent: codeEditorMessages.mergeConflictAcceptAllCurrent,
	acceptAllIncoming: codeEditorMessages.mergeConflictAcceptAllIncoming,
	acceptBoth: codeEditorMessages.mergeConflictAcceptBoth,
	acceptCurrent: codeEditorMessages.mergeConflictAcceptCurrent,
	acceptIncoming: codeEditorMessages.mergeConflictAcceptIncoming,
	acceptSelection: codeEditorMessages.mergeConflictAcceptSelection,
	compare: codeEditorMessages.mergeConflictCompare,
	goToNext: codeEditorMessages.mergeConflictNext,
	goToPrevious: codeEditorMessages.mergeConflictPrevious,
} as const satisfies Readonly<Record<FileTabMergeConflictCommand, MessageDescriptor>>;

const COMMANDS: readonly FileTabMergeConflictCommand[] = [
	'acceptAllBoth',
	'acceptAllCurrent',
	'acceptAllIncoming',
	'acceptBoth',
	'acceptCurrent',
	'acceptIncoming',
	'acceptSelection',
	'compare',
	'goToNext',
	'goToPrevious',
];

const CATEGORY = { id: 'merge-conflict', title: codeEditorMessages.mergeConflictCategory };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };
/** The editor is gone, or its text has no conflicts left. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

const INPUT: ActionInputValidation<FileTabMergeConflictInput> = {
	name: 'FileTabMergeConflictInput',
	parse: (input) => {
		if (input === undefined) return { data: undefined, success: true };
		const line =
			typeof input === 'object' && input !== null && 'line' in input ? input.line : undefined;
		return typeof line === 'number'
			? { data: { line }, success: true }
			: { code: 'expected-file-tab-merge-conflict-input', success: false };
	},
};

function offers(
	command: FileTabMergeConflictCommand,
	{ resource, writable }: FileTabMergeConflictsEditor,
): boolean {
	switch (command) {
		case 'acceptAllBoth':
		case 'acceptAllCurrent':
		case 'acceptAllIncoming':
		case 'acceptBoth':
		case 'acceptCurrent':
		case 'acceptIncoming':
		case 'acceptSelection':
			return writable;
		case 'compare':
			return resource !== null;
		case 'goToNext':
		case 'goToPrevious':
			return true;
	}
}

/**
 * VS Code's merge conflict commands as Actions while an editor's text has conflicts, null while none
 * has: each accepts a side of the conflict at the cursor or of all of them, moves the cursor among
 * them, or compares both sides of every conflict in a diff that opens at the one at the cursor. A
 * command that finds no conflict there says so.
 */
export function useFileTabMergeConflictActions(editor: FileTabMergeConflictsEditor | null): void {
	const intl = useOrchbeeIntl();
	const workspaceId = useFileOverlayHostWorkspaceId();
	const { actionRuntime, actionScope, inform } = useFileOverlayHostEditor();
	const availability = useMemoizedFn(
		(command: FileTabMergeConflictCommand): ActionAvailability =>
			editor !== null && offers(command, editor) ? ENABLED : HIDDEN,
	);
	const say = (message: MessageDescriptor): ActionResult<void> => {
		inform(intl.formatMessage(message));
		return UNCHANGED;
	};
	const accepted = (
		outcome: ReturnType<CodeEditorMergeConflicts['acceptSelection']>,
	): ActionResult<void> => {
		switch (outcome) {
			case 'accepted':
				return COMPLETED;
			case 'ancestors':
				return say(codeEditorMessages.mergeConflictInAncestors);
			case 'outside':
				return say(codeEditorMessages.mergeConflictOutside);
			case 'splitter':
				return say(codeEditorMessages.mergeConflictInSplitter);
		}
	};
	const moved = (outcome: ReturnType<CodeEditorMergeConflicts['goTo']>): ActionResult<void> => {
		if (outcome === 'only') return say(codeEditorMessages.mergeConflictNoOther);
		return outcome === 'none' ? SCOPE_CHANGED : COMPLETED;
	};
	const compare = (
		{ mergeConflicts, name, resource, tabId }: FileTabMergeConflictsEditor,
		line: number | undefined,
	): ActionResult<void> => {
		if (resource === null) return SCOPE_CHANGED;
		const lineNumber = mergeConflicts.comparedLine(line);
		if (lineNumber === null) return say(codeEditorMessages.mergeConflictOutside);
		const input = {
			change: {
				kind: 'change',
				left: { kind: 'conflicts', resource, side: 'current' },
				right: { kind: 'conflicts', resource, side: 'incoming' },
				title: intl.formatMessage(codeEditorMessages.mergeConflictCompareTitle, { name }),
			},
			focus: true,
			from: tabId,
			preview: true,
			selection: {
				endColumn: 1,
				endLineNumber: lineNumber,
				startColumn: 1,
				startLineNumber: lineNumber,
			},
			workspaceId,
		};
		const invocation = { scope: actionScope, source: 'button' } as const;
		actionRuntime.execute(FILE_OVERLAY_ACTION_IDS.openFile, input, invocation);
		return COMPLETED;
	};
	const execute = useMemoizedFn(
		(
			command: FileTabMergeConflictCommand,
			input: FileTabMergeConflictInput,
			context: ActionExecutionContext,
		): ActionResult<void> => {
			if (editor === null) return SCOPE_CHANGED;
			const { mergeConflicts } = editor;
			const line = input?.line;
			context.markCommitted();
			switch (command) {
				case 'acceptAllBoth':
					mergeConflicts.acceptAll('both');
					return COMPLETED;
				case 'acceptAllCurrent':
					mergeConflicts.acceptAll('current');
					return COMPLETED;
				case 'acceptAllIncoming':
					mergeConflicts.acceptAll('incoming');
					return COMPLETED;
				case 'acceptBoth':
					return accepted(mergeConflicts.accept('both', line));
				case 'acceptCurrent':
					return accepted(mergeConflicts.accept('current', line));
				case 'acceptIncoming':
					return accepted(mergeConflicts.accept('incoming', line));
				case 'acceptSelection':
					return accepted(mergeConflicts.acceptSelection());
				case 'compare':
					return compare(editor, line);
				case 'goToNext':
					return moved(mergeConflicts.goTo('next'));
				case 'goToPrevious':
					return moved(mergeConflicts.goTo('previous'));
			}
		},
	);
	const shown = editor !== null;
	useEffect(() => {
		if (!shown) return undefined;
		const registrations = COMMANDS.map((command) =>
			actionRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => 'merge-conflict',
						mode: 'foreground',
					},
					getAvailability: () => availability(command),
					handler: { execute: (context, input) => execute(command, input, context) },
					id: MERGE_CONFLICT_ACTION_IDS[command],
					input: INPUT,
					title: TITLES[command],
				}),
			),
		);
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, availability, execute, shown]);
}
