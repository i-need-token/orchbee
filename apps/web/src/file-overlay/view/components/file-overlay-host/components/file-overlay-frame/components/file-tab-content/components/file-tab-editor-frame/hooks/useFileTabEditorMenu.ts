import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import {
	formatKeyboardShortcutChord,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';
import { useState } from 'react';

import type { CodeEditorTextHandle } from '../../../../../../../../../../../code-editor';
import { FILE_OVERLAY_GIT_ACTION_IDS } from '../../../../../../../../../../file-overlay-actions';
import type {
	FileOverlayEditorHost,
	FileOverlayMenuCommand,
	FileOverlayMenuEntry,
} from '../../../../../../../../../file-overlay-contract';
import {
	FILE_TAB_EDITOR_MENU_LABELS,
	fileTabEditorMenuGroups,
	type FileTabEditorMenuCommand,
	type FileTabEditorMenuFacts,
	type FileTabRangeCommand,
} from '../utils/file-tab-editor-menu';

interface FileTabEditorMenuState {
	readonly entries: readonly FileOverlayMenuEntry[];
	readonly open: boolean;
}

const CLOSED: FileTabEditorMenuState = { entries: [], open: false };

/**
 * The keys VS Code's menu shows beside the editor's items, with the platform's command modifier:
 * the editor binds Change All Occurrences, and the browser the clipboard's.
 */
const KEY_CODES: Readonly<
	Record<
		Exclude<FileTabEditorMenuCommand, FileTabRangeCommand | 'workbench.action.showCommands'>,
		string
	>
> = {
	'editor.action.changeAll': 'F2',
	'editor.action.clipboardCopyAction': 'KeyC',
	'editor.action.clipboardCutAction': 'KeyX',
	'editor.action.clipboardPasteAction': 'KeyV',
};

/** The Actions the range commands run on the diff. */
const RANGE_ACTION_IDS: Readonly<Record<FileTabRangeCommand, string>> = {
	'git.revertSelectedRanges': FILE_OVERLAY_GIT_ACTION_IDS.revertRanges,
	'git.stageSelectedRanges': FILE_OVERLAY_GIT_ACTION_IDS.stageRanges,
	'git.unstageSelectedRanges': FILE_OVERLAY_GIT_ACTION_IDS.unstageRanges,
};

function isRangeCommand(command: FileTabEditorMenuCommand): command is FileTabRangeCommand {
	return command in RANGE_ACTION_IDS;
}

interface FileTabEditorMenu {
	/** Runs a chosen item once the editor has the keys. */
	readonly choose: (entry: FileOverlayMenuCommand) => void;
	/** The items as the menu opened, kept while it closes. */
	readonly entries: readonly FileOverlayMenuEntry[];
	readonly finalFocus: () => false;
	readonly onOpenChange: (open: boolean, details: { readonly event: Event }) => void;
	readonly open: boolean;
}

/**
 * The editor's menu, in place of Monaco's, as VS Code's editor context menu shows the items Orchbee
 * offers. It opens only where the editor lets a right click or the menu key through, and takes its
 * items as it opens, those of a Git diff by what `diffVersion` answers then; a chosen item runs with
 * the keys in the editor, as a dismissed menu returns them there.
 */
export function useFileTabEditorMenu(
	handle: CodeEditorTextHandle | null,
	host: FileOverlayEditorHost,
	platform: KeyboardShortcutPlatform,
	diffVersion: (() => FileTabEditorMenuFacts['diffVersion']) | undefined,
): FileTabEditorMenu {
	const intl = useOrchbeeIntl();
	const [menu, setMenu] = useState<FileTabEditorMenuState>(CLOSED);
	const item = (
		editor: CodeEditorTextHandle,
		command: FileTabEditorMenuCommand,
	): FileOverlayMenuCommand => {
		const label = intl.formatMessage(FILE_TAB_EDITOR_MENU_LABELS[command]);
		if (command === 'workbench.action.showCommands') {
			return {
				disabled: false,
				id: command,
				kind: 'command',
				label,
				run: host.searchActions,
				shortcut: host.searchActionsShortcut,
			};
		}
		if (isRangeCommand(command)) {
			const actionId = RANGE_ACTION_IDS[command];
			const invocation = { scope: host.actionScope, source: 'context-menu' } as const;
			return {
				disabled: false,
				id: command,
				kind: 'command',
				label,
				// A failure says so on its own card.
				run: () => {
					host.actionRuntime.execute(actionId, undefined, invocation);
				},
				shortcut: host.shortcutLabelForAction(actionId),
			};
		}
		return {
			disabled: false,
			id: command,
			kind: 'command',
			label,
			run: () => editor.run(command),
			shortcut: formatKeyboardShortcutChord(
				{ code: KEY_CODES[command], modifiers: ['mod'] },
				platform,
			),
		};
	};
	const onOpenChange = useMemoizedFn((open: boolean, details: { readonly event: Event }) => {
		if (!open) {
			setMenu((current) => ({ ...current, open: false }));
			return;
		}
		const { target } = details.event;
		if (handle === null || !(target instanceof Node) || !handle.contains(target)) return;
		const groups = fileTabEditorMenuGroups({
			changeAll: handle.supports('editor.action.changeAll'),
			diffVersion: diffVersion?.() ?? null,
			writable: handle.writable(),
		});
		const entries = groups.flatMap((group, index): FileOverlayMenuEntry[] => [
			...(index === 0 ? [] : [{ id: `separator-${index}`, kind: 'separator' as const }]),
			...group.map((command) => item(handle, command)),
		]);
		setMenu({ entries, open: true });
	});
	const choose = useMemoizedFn((entry: FileOverlayMenuCommand) => {
		handle?.focus();
		entry.run();
	});
	const finalFocus = useMemoizedFn((): false => {
		const { activeElement, body } = document;
		// A chosen item or a press outside has placed the keys already; Base UI would take them back.
		const placed =
			activeElement !== null &&
			activeElement !== body &&
			activeElement.closest('[role="menu"]') === null;
		if (!placed) handle?.focus();
		return false;
	});
	return { choose, entries: menu.entries, finalFocus, onOpenChange, open: menu.open };
}
