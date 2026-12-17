import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	codeEditorMessages,
	fileOverlayMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import {
	formatKeyboardShortcutChord,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';
import { useEffect, useRef, useState, type RefObject } from 'react';

import {
	CODE_EDITOR_ACTION_IDS,
	inStickyScroll,
	type CodeEditorCommands,
} from '../../../../../../../../../../../code-editor';
import {
	FILE_OVERLAY_BREADCRUMBS_ACTION_IDS,
	FILE_OVERLAY_GIT_ACTION_IDS,
} from '../../../../../../../../../../file-overlay-actions';
import type {
	FileOverlayEditorHost,
	FileOverlayMenuCommand,
	FileOverlayMenuEntry,
} from '../../../../../../../../../file-overlay-contract';
import { FORMAT_DOCUMENT_COMMAND } from '../../../constants/editor-commands';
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

/** The items that Actions of their own stand for. */
type FileTabActionCommand = FileTabRangeCommand | typeof FORMAT_DOCUMENT_COMMAND;

/**
 * The keys VS Code's menu shows beside the editor's items, with the platform's command modifier:
 * the editor binds Change All Occurrences, and the browser the clipboard's.
 */
const KEY_CODES: Readonly<
	Record<
		Exclude<FileTabEditorMenuCommand, FileTabActionCommand | 'workbench.action.showCommands'>,
		string
	>
> = {
	'editor.action.changeAll': 'F2',
	'editor.action.clipboardCopyAction': 'KeyC',
	'editor.action.clipboardCutAction': 'KeyX',
	'editor.action.clipboardPasteAction': 'KeyV',
};

/** The Actions these items run: Format Document on the text, and the range commands on the diff. */
const ACTION_IDS: Readonly<Record<FileTabActionCommand, string>> = {
	[FORMAT_DOCUMENT_COMMAND]: CODE_EDITOR_ACTION_IDS.formatDocument,
	'git.revertSelectedRanges': FILE_OVERLAY_GIT_ACTION_IDS.revertRanges,
	'git.stageSelectedRanges': FILE_OVERLAY_GIT_ACTION_IDS.stageRanges,
	'git.unstageSelectedRanges': FILE_OVERLAY_GIT_ACTION_IDS.unstageRanges,
};

function isActionCommand(command: FileTabEditorMenuCommand): command is FileTabActionCommand {
	return command in ACTION_IDS;
}

interface FileTabEditorMenuOptions {
	readonly commands: CodeEditorCommands | null;
	readonly diffVersion: (() => FileTabEditorMenuFacts['diffVersion']) | undefined;
	readonly host: FileOverlayEditorHost;
	readonly platform: KeyboardShortcutPlatform;
	/** The menu's trigger, around the editor. */
	readonly rootReference: RefObject<HTMLElement | null>;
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
 * the keys in the editor, as a dismissed menu returns them there. The lines an editor keeps at its
 * top open VS Code's menu of their own.
 */
export function useFileTabEditorMenu({
	commands,
	diffVersion,
	host,
	platform,
	rootReference,
}: FileTabEditorMenuOptions): FileTabEditorMenu {
	const intl = useOrchbeeIntl();
	const [menu, setMenu] = useState<FileTabEditorMenuState>(CLOSED);
	const stickyScrollEvent = useRef<Event | null>(null);
	useEffect(() => {
		const root = rootReference.current;
		if (root === null) return undefined;
		// Monaco opens its menu as the event reaches those lines, so it starts again around the editor.
		const onContextMenu = (event: MouseEvent): void => {
			if (!(event.target instanceof Element) || !inStickyScroll(event.target)) return;
			event.preventDefault();
			event.stopPropagation();
			const { button, clientX, clientY } = event;
			stickyScrollEvent.current = new MouseEvent('contextmenu', {
				bubbles: true,
				button,
				cancelable: true,
				clientX,
				clientY,
			});
			root.dispatchEvent(stickyScrollEvent.current);
		};
		root.addEventListener('contextmenu', onContextMenu, true);
		return () => root.removeEventListener('contextmenu', onContextMenu, true);
	}, [rootReference]);
	/** What a menu shows of an Action that switches how editors show; null where there is none. */
	const toggleItem = (
		actionId: string,
		id: string,
		{ off, on }: { readonly off: MessageDescriptor; readonly on: MessageDescriptor },
	): FileOverlayMenuCommand | null => {
		const invocation = { scope: host.actionScope, source: 'context-menu' } as const;
		const availability = host.actionRuntime.resolveAction(
			actionId,
			undefined,
			invocation,
		)?.availability;
		if (availability === undefined || availability.kind === 'hidden') return null;
		const checked = availability.checked === true;
		return {
			checked,
			disabled: availability.kind === 'disabled',
			id,
			kind: 'command',
			label: intl.formatMessage(checked ? on : off),
			run: () => {
				host.actionRuntime.execute(actionId, undefined, invocation);
			},
			shortcut: host.shortcutLabelForAction(actionId),
		};
	};
	/** VS Code's menu of the sticky lines, by its commands' names. */
	const stickyScrollItems = (): readonly FileOverlayMenuCommand[] =>
		[
			toggleItem(FILE_OVERLAY_BREADCRUMBS_ACTION_IDS.toggle, 'breadcrumbs.toggle', {
				off: fileOverlayMessages.toggleBreadcrumbs,
				on: fileOverlayMessages.breadcrumbs,
			}),
			toggleItem(CODE_EDITOR_ACTION_IDS.toggleStickyScroll, 'editor.action.toggleStickyScroll', {
				off: codeEditorMessages.toggleStickyScroll,
				on: codeEditorMessages.stickyScroll,
			}),
		].filter((entry) => entry !== null);
	const item = (
		editor: CodeEditorCommands,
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
		if (isActionCommand(command)) {
			const actionId = ACTION_IDS[command];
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
		if (details.event === stickyScrollEvent.current) {
			const entries = stickyScrollItems();
			if (entries.length > 0) setMenu({ entries, open: true });
			return;
		}
		const { target } = details.event;
		if (commands === null || !(target instanceof Node) || !commands.contains(target)) return;
		const groups = fileTabEditorMenuGroups({
			changeAll: commands.supports('editor.action.changeAll'),
			diffVersion: diffVersion?.() ?? null,
			format: commands.supports(FORMAT_DOCUMENT_COMMAND),
			writable: commands.writable(),
		});
		const entries = groups.flatMap((group, index): FileOverlayMenuEntry[] => [
			...(index === 0 ? [] : [{ id: `separator-${index}`, kind: 'separator' as const }]),
			...group.map((command) => item(commands, command)),
		]);
		setMenu({ entries, open: true });
	});
	const choose = useMemoizedFn((entry: FileOverlayMenuCommand) => {
		commands?.focus();
		entry.run();
	});
	const finalFocus = useMemoizedFn((): false => {
		const { activeElement, body } = document;
		// A chosen item or a press outside has placed the keys already; Base UI would take them back.
		const placed =
			activeElement !== null &&
			activeElement !== body &&
			activeElement.closest('[role="menu"]') === null;
		if (!placed) commands?.focus();
		return false;
	});
	return { choose, entries: menu.entries, finalFocus, onOpenChange, open: menu.open };
}
