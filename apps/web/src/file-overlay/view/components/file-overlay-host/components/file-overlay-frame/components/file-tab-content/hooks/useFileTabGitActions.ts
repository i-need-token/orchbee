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
	FileOverlayFileGit,
	FileOverlayMenuCommand,
	FileOverlayStagedText,
} from '../../../../../../../file-overlay-contract';
import {
	useFileOverlayHostCommands,
	useFileOverlayHostEditor,
} from '../../../../../contexts/file-overlay-host-store';
import { useFileOverlayFrameContentMenu } from '../../../contexts/file-overlay-frame-store';
import { useFileTabGit } from './useFileTabGit';
import { useFileTabMenuCommands } from './useFileTabMenuCommands';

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
	git: FileOverlayFileGit,
): ActionAvailability {
	if (!editor.current()) return HIDDEN;
	const offered = (): boolean => {
		// The text and its tab are all that undoing a change needs.
		if (command === 'revertRanges') {
			return editor.version === 'workingTree' && editor.ranges() !== null;
		}
		// Nothing can be staged in a repository that no session shows.
		const file = git.file(editor.resource);
		if (file === null) return false;
		switch (command) {
			case 'stage':
				return editor.version === 'workingTree' && (editor.diff || file.unstaged || file.merge);
			case 'stageRanges':
				return editor.version === 'workingTree' && editor.ranges() !== null;
			case 'unstage':
				return editor.diff ? editor.version === 'index' : file.staged;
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
	const git = useFileTabGit(editor?.tabId ?? null);
	const commands = useFileOverlayHostCommands();
	const { actionRuntime, actionScope, inform } = useFileOverlayHostEditor();
	const menuCommands = useFileTabMenuCommands();
	const availability = useMemoizedFn(
		(command: FileTabGitCommand): ActionAvailability =>
			editor === null || git === null ? HIDDEN : availabilityOf(command, editor, git),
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
		if (edit.kind === 'unavailable' || encoding === null || git === null) return UNCHANGED;
		context.markCommitted();
		const { text } = edit;
		return git.stageText(target.resource, { ...encoding, text }, context.signal);
	};
	const execute = useMemoizedFn(
		async (
			command: FileTabGitCommand,
			context: ActionExecutionContext,
		): Promise<ActionResult<void>> => {
			const ranges = editor?.ranges() ?? null;
			if (editor === null || git === null) return SCOPE_CHANGED;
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
					return git.stage(editor.resource, context);
				case 'stageRanges':
					if (ranges === null) return SCOPE_CHANGED;
					return stageEdit(editor, await ranges.stage(), context);
				case 'unstage':
					context.markCommitted();
					return git.unstage(editor.resource, context.signal);
				case 'unstageRanges':
					if (ranges === null) return SCOPE_CHANGED;
					// VS Code unstages ranges only of a file that Staged Changes lists.
					if (git.file(editor.resource)?.staged !== true) return UNCHANGED;
					return stageEdit(editor, await ranges.unstage(), context);
			}
		},
	);
	const shown = editor !== null && git !== null;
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
	// Where the file is listed stays current only while the rows are followed; the Stage and
	// Unstage rows that menus and Action search read stand as each change of it says.
	useEffect(() => git?.subscribe(() => actionRuntime.notifyChanged()), [actionRuntime, git]);
	const menu = useMemoizedFn((): readonly FileOverlayMenuCommand[] => {
		if (editor === null) return [];
		// VS Code lists Stage Changes for a file in Changes, not for one Merge Changes lists.
		const stages = editor.diff || git?.file(editor.resource)?.unstaged === true;
		return menuCommands(
			(editor.diff ? DIFF_MENU : FILE_MENU)
				.filter((command) => command !== 'stage' || stages)
				.map((command) => ({
					actionId: FILE_OVERLAY_GIT_ACTION_IDS[command],
					id: COMMANDS[command].id,
					input: undefined,
					label: COMMANDS[command].title,
				})),
		);
	});
	useFileOverlayFrameContentMenu(menu, '2_git');
}
