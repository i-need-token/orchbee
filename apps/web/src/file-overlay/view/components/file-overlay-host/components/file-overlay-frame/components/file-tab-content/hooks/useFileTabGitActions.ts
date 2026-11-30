import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionExecutionContext,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { sourceControlMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import { useEffect } from 'react';

import type {
	CodeEditorRangeEdit,
	CodeEditorRangeEdits,
} from '../../../../../../../../../code-editor';
import type { FileResource } from '../../../../../../../../../file-session';
import { FILE_OVERLAY_GIT_ACTION_IDS } from '../../../../../../../../file-overlay-actions';
import type {
	FileOverlayChanges,
	FileOverlayMenuCommand,
	FileOverlayStagedText,
} from '../../../../../../../file-overlay-contract';
import {
	useFileOverlayHostChanges,
	useFileOverlayHostCommands,
	useFileOverlayHostEditor,
} from '../../../../../contexts/file-overlay-host-store';
import { useFileOverlayFrameContentMenu } from '../../../contexts/file-overlay-frame-store';

type FileTabGitCommand = keyof typeof FILE_OVERLAY_GIT_ACTION_IDS;

/** The version of its file that an editor's text is, which tells VS Code's Git commands apart. */
export type FileTabGitVersion = 'index' | 'workingTree';

/** An editor that VS Code's Git commands act on. */
interface FileTabGitEditor {
	/** Whether the commands act on the editor now: on a diff only while its right side is current. */
	readonly current: () => boolean;
	/** Whether the editor is a diff, whose menus show the commands whatever there is to stage. */
	readonly diff: boolean;
	/** How the file's text is encoded, which what is staged of it is too; null while none shows. */
	readonly encoding: () => Omit<FileOverlayStagedText, 'text'> | null;
	/** The changes the selections touch; null where the text is compared with no version to act on. */
	readonly ranges: () => CodeEditorRangeEdits | null;
	readonly resource: FileResource;
	readonly tabId: string;
	readonly version: FileTabGitVersion;
}

interface FileTabGitCommandFacts {
	/** VS Code's identity for the command, which its menu item keeps. */
	readonly id: string;
	readonly title: MessageDescriptor;
}

const COMMANDS = {
	revertRanges: {
		id: 'git.revertSelectedRanges',
		title: sourceControlMessages.revertSelectedRanges,
	},
	stage: { id: 'git.stage', title: sourceControlMessages.stage },
	stageRanges: {
		id: 'git.stageSelectedRanges',
		title: sourceControlMessages.stageSelectedRanges,
	},
	unstage: { id: 'git.unstage', title: sourceControlMessages.unstage },
	unstageRanges: {
		id: 'git.unstageSelectedRanges',
		title: sourceControlMessages.unstageSelectedRanges,
	},
} as const satisfies Readonly<Record<FileTabGitCommand, FileTabGitCommandFacts>>;

/** VS Code's `2_git` group of the editor title, in its order, for a diff and for a file's editor. */
const DIFF_MENU: readonly FileTabGitCommand[] = [
	'stage',
	'stageRanges',
	'unstage',
	'unstageRanges',
	'revertRanges',
];
const FILE_MENU: readonly FileTabGitCommand[] = ['stage', 'unstage'];

const CATEGORY = { id: 'git', title: sourceControlMessages.actionCategory };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };
/** The editor is gone, or shows another file. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

function availabilityOf(
	command: FileTabGitCommand,
	editor: FileTabGitEditor,
	changes: FileOverlayChanges,
): ActionAvailability {
	if (!editor.current()) return HIDDEN;
	const offered = (): boolean => {
		switch (command) {
			case 'revertRanges':
			case 'stageRanges':
				return editor.version === 'workingTree' && editor.ranges() !== null;
			case 'stage': {
				if (editor.version !== 'workingTree') return false;
				if (editor.diff) return true;
				const file = changes.file(editor.resource);
				return file !== null && (file.unstaged || file.merge);
			}
			case 'unstage':
				return editor.diff
					? editor.version === 'index'
					: changes.file(editor.resource)?.staged === true;
			case 'unstageRanges':
				return editor.version === 'index' && editor.ranges() !== null;
		}
	};
	return offered() ? ENABLED : HIDDEN;
}

/**
 * VS Code's Git commands on the editor the active tab shows, as Actions while it shows, and the ones
 * VS Code lists in the editor title's More Actions: Stage and Unstage Changes of its file, and Stage,
 * Unstage and Revert Selected Ranges of the changes its selections touch, the last of which saves the
 * file it changed. An editor of no repository's file, and a null one, offers none.
 */
export function useFileTabGitActions(editor: FileTabGitEditor | null): void {
	const intl = useOrchbeeIntl();
	const changes = useFileOverlayHostChanges();
	const commands = useFileOverlayHostCommands();
	const { actionRuntime, actionScope, inform, shortcutLabelForAction } = useFileOverlayHostEditor();
	const availability = useMemoizedFn(
		(command: FileTabGitCommand): ActionAvailability =>
			editor === null || changes === null ? HIDDEN : availabilityOf(command, editor, changes),
	);
	/** Says that the selections touch no change, as VS Code's Git does. */
	const untouched = (): ActionResult<void> => {
		inform(intl.formatMessage(sourceControlMessages.rangesWithoutChanges));
		return UNCHANGED;
	};
	const stageEdit = async (
		target: FileTabGitEditor,
		edit: CodeEditorRangeEdit,
		context: ActionExecutionContext,
	): Promise<ActionResult<void>> => {
		if (edit.kind === 'untouched') return untouched();
		const encoding = target.encoding();
		if (edit.kind === 'unavailable' || encoding === null || changes === null) return UNCHANGED;
		context.markCommitted();
		const { text } = edit;
		return changes.stageText(target.resource, { ...encoding, text }, context.signal);
	};
	const execute = useMemoizedFn(
		async (
			command: FileTabGitCommand,
			context: ActionExecutionContext,
		): Promise<ActionResult<void>> => {
			const ranges = editor?.ranges() ?? null;
			if (editor === null || changes === null) return SCOPE_CHANGED;
			switch (command) {
				case 'revertRanges': {
					if (ranges === null) return SCOPE_CHANGED;
					context.markCommitted();
					const outcome = await ranges.revert();
					if (outcome === 'untouched') return untouched();
					if (outcome === 'unavailable') return UNCHANGED;
					void commands.saveTab(editor.tabId);
					return COMPLETED;
				}
				case 'stage':
					context.markCommitted();
					return changes.stage(editor.resource, context.signal);
				case 'stageRanges':
					if (ranges === null) return SCOPE_CHANGED;
					return stageEdit(editor, await ranges.stage(), context);
				case 'unstage':
					context.markCommitted();
					return changes.unstage(editor.resource, context.signal);
				case 'unstageRanges':
					if (ranges === null) return SCOPE_CHANGED;
					// VS Code unstages ranges only of a file that Staged Changes lists.
					if (changes.file(editor.resource)?.staged !== true) return UNCHANGED;
					return stageEdit(editor, await ranges.unstage(), context);
			}
		},
	);
	const shown = editor !== null && changes !== null;
	useEffect(() => {
		if (!shown) return undefined;
		const registrations = DIFF_MENU.map((command) =>
			actionRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution: {
						// VS Code runs a repository's operations one after another.
						concurrency: 'serialize',
						concurrencyKey: () => 'git',
						mode: 'foreground',
					},
					getAvailability: () => availability(command),
					handler: { execute: (context) => execute(command, context) },
					// VS Code parity: git.stage, git.unstage and the range commands of both.
					id: FILE_OVERLAY_GIT_ACTION_IDS[command],
					input: noActionInput,
					title: COMMANDS[command].title,
				}),
			),
		);
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, availability, execute, shown]);
	// Where the file is listed stays current only while the rows are followed.
	useEffect(() => changes?.subscribe(() => undefined), [changes]);
	const menu = useMemoizedFn((): readonly FileOverlayMenuCommand[] => {
		if (editor === null) return [];
		const invocation = { scope: actionScope, source: 'menu' } as const;
		return (editor.diff ? DIFF_MENU : FILE_MENU).flatMap((command): FileOverlayMenuCommand[] => {
			// VS Code lists Stage Changes for a file in Changes, not for one Merge Changes lists.
			if (
				command === 'stage' &&
				!editor.diff &&
				changes?.file(editor.resource)?.unstaged !== true
			) {
				return [];
			}
			const actionId = FILE_OVERLAY_GIT_ACTION_IDS[command];
			const resolved = actionRuntime.resolveAction(actionId, undefined, invocation);
			if (resolved === null || resolved.availability.kind === 'hidden') return [];
			const { id, title } = COMMANDS[command];
			return [
				{
					disabled: resolved.availability.kind === 'disabled',
					id,
					kind: 'command',
					label: intl.formatMessage(title),
					// A failure says so on its own card.
					run: () => {
						actionRuntime.execute(actionId, undefined, invocation);
					},
					shortcut: shortcutLabelForAction(actionId),
				},
			];
		});
	});
	useFileOverlayFrameContentMenu(menu);
}
