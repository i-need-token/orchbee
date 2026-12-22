import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionExecutionContext,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { sourceControlMessages, type MessageDescriptor } from '@orchbee/i18n';
import { useEffect, type ComponentProps } from 'react';

import type {
	CodeEditorQuickDiff,
	loadCodeEditor,
} from '../../../../../../../../../../../../../code-editor';
import type { FileResource } from '../../../../../../../../../../../../../file-session';
import { FILE_OVERLAY_QUICK_DIFF_ACTION_IDS } from '../../../../../../../../../../../../file-overlay-actions';
import {
	useFileOverlayHostCommands,
	useFileOverlayHostEditor,
} from '../../../../../../../../../contexts/file-overlay-host-store';
import { useFileTabGit } from '../../../../../hooks/useFileTabGit';

type TextDocument = ComponentProps<
	Awaited<ReturnType<typeof loadCodeEditor>>['CodeEditorTextView']
>['document'];

/** A file's editor whose changes the Actions act on. */
interface FileTabQuickDiffEditor {
	/** The file's text. */
	readonly document: TextDocument;
	readonly quickDiff: CodeEditorQuickDiff;
	readonly resource: FileResource;
	readonly tabId: string;
}

type FileTabQuickDiffCommand = keyof typeof FILE_OVERLAY_QUICK_DIFF_ACTION_IDS;

interface FileTabQuickDiffCommandFacts {
	/** Whether Action search lists it, as VS Code's command palette does. */
	readonly listed: boolean;
	readonly title: MessageDescriptor;
}

const COMMANDS = {
	// VS Code parity: closeQuickDiff.
	close: { listed: false, title: sourceControlMessages.closeQuickDiff },
	// VS Code parity: workbench.action.editor.nextChange.
	goToNext: { listed: true, title: sourceControlMessages.goToNextChange },
	// VS Code parity: workbench.action.editor.previousChange.
	goToPrevious: { listed: true, title: sourceControlMessages.goToPreviousChange },
	// VS Code parity: git.revertChange.
	revert: { listed: false, title: sourceControlMessages.revertChange },
	// VS Code parity: editor.action.dirtydiff.next.
	showNext: { listed: true, title: sourceControlMessages.showNextChange },
	// VS Code parity: editor.action.dirtydiff.previous.
	showPrevious: { listed: true, title: sourceControlMessages.showPreviousChange },
	// VS Code parity: git.stageChange.
	stage: { listed: false, title: sourceControlMessages.stageChange },
	// VS Code parity: toggleQuickDiffWidgetFocus.
	toggleFocus: { listed: false, title: sourceControlMessages.toggleQuickDiffFocus },
} as const satisfies Readonly<Record<FileTabQuickDiffCommand, FileTabQuickDiffCommandFacts>>;

const COMMAND_NAMES: readonly FileTabQuickDiffCommand[] = [
	'close',
	'goToNext',
	'goToPrevious',
	'revert',
	'showNext',
	'showPrevious',
	'stage',
	'toggleFocus',
];

const CATEGORY = { id: 'git', title: sourceControlMessages.actionCategory };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

function offers(command: FileTabQuickDiffCommand, quickDiff: CodeEditorQuickDiff): boolean {
	switch (command) {
		case 'close':
		case 'toggleFocus':
			return quickDiff.peek() !== null;
		case 'goToNext':
		case 'goToPrevious':
		case 'showNext':
		case 'showPrevious':
			return quickDiff.hasChanges();
		case 'revert':
		case 'stage':
			return quickDiff.peek()?.kind === 'primary';
	}
}

/**
 * VS Code's Quick Diff commands on the editor of the active tab's file, as Actions while it shows:
 * the peek and the cursor move among the file's changes, and the peek's change is staged, or undone
 * in the file, which is then saved, with the cursor left below the line it starts at.
 */
export function useFileTabQuickDiffActions(editor: FileTabQuickDiffEditor): void {
	const fileGit = useFileTabGit(editor.tabId);
	const commands = useFileOverlayHostCommands();
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const availability = useMemoizedFn(
		(command: FileTabQuickDiffCommand): ActionAvailability =>
			offers(command, editor.quickDiff) ? ENABLED : HIDDEN,
	);
	const stage = async (signal: AbortSignal): Promise<ActionResult<void>> => {
		const { document, quickDiff, resource } = editor;
		const change = await quickDiff.change();
		const state = document.getState();
		if (change === null || fileGit === null || state.kind !== 'text') return UNCHANGED;
		const { bom, encoding } = state.content;
		const staged = fileGit.stageText(resource, { bom, encoding, text: change.staged }, signal);
		change.leave();
		return staged;
	};
	const execute = useMemoizedFn(
		async (
			command: FileTabQuickDiffCommand,
			context: ActionExecutionContext,
		): Promise<ActionResult<void>> => {
			const { quickDiff, tabId } = editor;
			context.markCommitted();
			switch (command) {
				case 'close':
					quickDiff.closePeek();
					return COMPLETED;
				case 'goToNext':
					quickDiff.goToNext();
					return COMPLETED;
				case 'goToPrevious':
					quickDiff.goToPrevious();
					return COMPLETED;
				case 'revert': {
					const change = await quickDiff.change();
					if (change === null || !change.revert()) return UNCHANGED;
					change.leave();
					void commands.saveTab(tabId);
					return COMPLETED;
				}
				case 'showNext':
					quickDiff.showNext();
					return COMPLETED;
				case 'showPrevious':
					quickDiff.showPrevious();
					return COMPLETED;
				case 'stage':
					return stage(context.signal);
				case 'toggleFocus':
					quickDiff.togglePeekFocus();
					return COMPLETED;
			}
		},
	);
	useEffect(() => {
		const registrations = COMMAND_NAMES.map((command) => {
			const { listed, title } = COMMANDS[command];
			const git = command === 'revert' || command === 'stage';
			return actionRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution: {
						// VS Code runs a repository's operations one after another.
						concurrency: git ? 'serialize' : 'parallel',
						concurrencyKey: () => (git ? 'git' : 'quick-diff'),
						mode: 'foreground',
					},
					getAvailability: () => availability(command),
					getDiscoveryAvailability: () => (listed ? availability(command) : HIDDEN),
					handler: { execute: (context) => execute(command, context) },
					id: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS[command],
					input: noActionInput,
					title,
				}),
			);
		});
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, availability, execute]);
}
