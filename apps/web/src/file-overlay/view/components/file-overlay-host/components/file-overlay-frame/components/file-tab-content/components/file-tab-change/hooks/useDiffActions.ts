import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionExecutionContext,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	fileOverlayMessages,
	sourceControlMessages,
	useOrchbeeIntl,
	workbenchMessages,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { useEffect } from 'react';

import type { CodeEditorDiffHandle } from '../../../../../../../../../../../code-editor';
import {
	FILE_OVERLAY_ACTION_IDS,
	FILE_OVERLAY_DIFF_ACTION_IDS,
} from '../../../../../../../../../../file-overlay-actions';
import type { FileTabChange, FileTabSide } from '../../../../../../../../../../file-tab-inputs';
import {
	fileTabComparison,
	fileTabId,
	fileTabPath,
	splitFileTabPath,
} from '../../../../../../../../../../model';
import {
	useFileOverlayHostChangeDiffView,
	useFileOverlayHostCommands,
	useFileOverlayHostContents,
	useFileOverlayHostDiffView,
	useFileOverlayHostEditor,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostWorkspaceId,
} from '../../../../../../../contexts/file-overlay-host-store';
import { DIFF_ACTION_IDS } from '../constants/diff-action-ids';

type DiffCommand = keyof typeof DIFF_ACTION_IDS | keyof typeof FILE_OVERLAY_DIFF_ACTION_IDS;

interface DiffCommandFacts {
	readonly category: { readonly id: string; readonly title: MessageDescriptor };
	/** Whether VS Code's command palette lists it. */
	readonly listed: boolean;
	readonly title: MessageDescriptor;
}

interface DiffActionsOptions {
	readonly change: FileTabChange;
	/** The shown diff; null until it shows. */
	readonly handle: CodeEditorDiffHandle | null;
	/** Whether the left side takes edits, as a file compared with another does. */
	readonly originalWritable: boolean;
	readonly tabId: string;
}

const ACCESSIBLE_CATEGORY = {
	id: 'accessible-diff-viewer',
	title: fileOverlayMessages.diffCategoryAccessible,
};
const COMPARE_CATEGORY = { id: 'compare', title: fileOverlayMessages.diffCategoryCompare };
const DIFF_CATEGORY = { id: 'diff-editor', title: fileOverlayMessages.diffCategoryEditor };
const VIEW_CATEGORY = { id: 'view', title: workbenchMessages.actionCategoryView };

// VS Code parity: workbench.action.compareEditor.*, toggle.diff.*, diffEditor.* and
// editor.action.accessibleDiffViewer.*.
const COMMANDS = {
	collapseUnchanged: {
		category: DIFF_CATEGORY,
		listed: true,
		title: fileOverlayMessages.collapseAllUnchangedRegions,
	},
	goToNextChange: {
		category: VIEW_CATEGORY,
		listed: true,
		title: sourceControlMessages.goToNextChange,
	},
	goToNextDifference: {
		category: ACCESSIBLE_CATEGORY,
		listed: true,
		title: fileOverlayMessages.goToNextDifference,
	},
	goToPreviousChange: {
		category: VIEW_CATEGORY,
		listed: true,
		title: sourceControlMessages.goToPreviousChange,
	},
	goToPreviousDifference: {
		category: ACCESSIBLE_CATEGORY,
		listed: true,
		title: fileOverlayMessages.goToPreviousDifference,
	},
	openSide: {
		category: VIEW_CATEGORY,
		listed: true,
		title: fileOverlayMessages.openActiveDiffSide,
	},
	revert: { category: DIFF_CATEGORY, listed: true, title: fileOverlayMessages.revertDiff },
	showUnchanged: {
		category: DIFF_CATEGORY,
		listed: true,
		title: fileOverlayMessages.showAllUnchangedRegions,
	},
	swapSides: {
		category: COMPARE_CATEGORY,
		listed: true,
		title: fileOverlayMessages.swapDiffEditorSides,
	},
	switchSide: { category: DIFF_CATEGORY, listed: true, title: fileOverlayMessages.switchDiffSide },
	toggleInlineView: {
		category: COMPARE_CATEGORY,
		listed: true,
		title: fileOverlayMessages.toggleInlineView,
	},
	toggleMoves: {
		category: VIEW_CATEGORY,
		listed: false,
		title: fileOverlayMessages.showMovedCodeBlocks,
	},
	toggleUnchanged: {
		category: VIEW_CATEGORY,
		listed: false,
		title: fileOverlayMessages.toggleUnchangedRegions,
	},
	toggleWhitespace: {
		category: VIEW_CATEGORY,
		listed: false,
		title: fileOverlayMessages.showWhitespaceDifferences,
	},
} as const satisfies Readonly<Record<DiffCommand, DiffCommandFacts>>;

const ACTION_IDS: Readonly<Record<DiffCommand, string>> = {
	...DIFF_ACTION_IDS,
	...FILE_OVERLAY_DIFF_ACTION_IDS,
};

const ENABLED: ActionAvailability = { kind: 'enabled' };
const DISABLED: ActionAvailability = { kind: 'disabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };
/** The diff is gone, or shows other files. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

function isDiffCommand(command: string): command is DiffCommand {
	return Object.hasOwn(COMMANDS, command);
}

/** VS Code's editor commands run on the diff that has the keys. */
function runOnDiff(handle: CodeEditorDiffHandle, id: string): void {
	const { activeElement } = document;
	if (activeElement === null || !handle.contains(activeElement)) handle.focus();
	handle.run(id);
}

/**
 * VS Code's commands of the shown diff, as Actions while it shows: moving among its changes, from its
 * ends around, and in its accessible viewer; opening the side with the keys by itself; moving to the
 * other side, and two compared files changing places; taking back the changes the selection touches;
 * folding its unchanged lines; and how every diff shows, which the device remembers.
 */
export function useDiffActions({
	change,
	handle,
	originalWritable,
	tabId,
}: DiffActionsOptions): void {
	const intl = useOrchbeeIntl();
	const commands = useFileOverlayHostCommands();
	const contents = useFileOverlayHostContents();
	const focusRequest = useFileOverlayHostFocusRequest();
	const workspaceId = useFileOverlayHostWorkspaceId();
	const diffView = useFileOverlayHostDiffView();
	const changeDiffView = useFileOverlayHostChangeDiffView();
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const compared = originalWritable ? fileTabComparison(change) : null;
	const swapped: FileTabChange | null =
		compared === null
			? null
			: {
					kind: 'change',
					left: compared.right,
					right: compared.left,
					title: intl.formatMessage(fileOverlayMessages.compareTitle, {
						left: splitFileTabPath(fileTabPath(compared.right)).name,
						right: splitFileTabPath(fileTabPath(compared.left)).name,
					}),
				};
	const availability = useMemoizedFn((command: DiffCommand, source: string): ActionAvailability => {
		if (handle === null) return HIDDEN;
		if (source === 'command-surface' && !COMMANDS[command].listed) return HIDDEN;
		switch (command) {
			case 'goToNextChange':
			case 'goToPreviousChange':
				// VS Code greys the buttons and keeps the keys.
				return source === 'button' && handle.differences() !== 'changes' ? DISABLED : ENABLED;
			case 'goToNextDifference':
			case 'goToPreviousDifference':
				// VS Code's menu offers the viewer while it does not show.
				return source === 'menu' && handle.showsAccessibleViewer() ? HIDDEN : ENABLED;
			case 'revert':
				return handle.modified.writable() ? ENABLED : HIDDEN;
			case 'swapSides':
				return swapped === null ? HIDDEN : ENABLED;
			case 'toggleMoves':
				return { checked: diffView.showMoves, kind: 'enabled' };
			case 'toggleUnchanged':
				return { checked: diffView.hideUnchangedRegions, kind: 'enabled' };
			case 'toggleWhitespace':
				return { checked: !diffView.ignoreTrimWhitespace, kind: 'enabled' };
			case 'collapseUnchanged':
			case 'openSide':
			case 'showUnchanged':
			case 'switchSide':
			case 'toggleInlineView':
				return ENABLED;
		}
	});
	/** The side in a tab of its own, as a preview: a new file's, whose tab stays open, its own. */
	const openSide = (side: FileTabSide): void => {
		if (side.kind === 'untitled') {
			commands.selectTab(fileTabId(side, undefined), 'keyboard');
			return;
		}
		const { resource } = side;
		const opened =
			side.kind === 'file'
				? { resource }
				: {
						change: {
							kind: 'change',
							left: null,
							right: side,
							title: splitFileTabPath(resource.path).name,
						},
					};
		actionRuntime.execute(
			FILE_OVERLAY_ACTION_IDS.openFile,
			{ ...opened, focus: true, from: tabId, preview: true, workspaceId },
			{ scope: actionScope, source: 'button' },
		);
	};
	const execute = useMemoizedFn(
		(
			command: DiffCommand,
			context: ActionExecutionContext,
		): Promise<ActionResult<void>> | ActionResult<void> => {
			if (handle === null) return SCOPE_CHANGED;
			context.markCommitted();
			switch (command) {
				case 'collapseUnchanged':
					runOnDiff(handle, 'diffEditor.collapseAllUnchangedRegions');
					break;
				case 'goToNextChange':
					handle.goToChange('next');
					break;
				case 'goToNextDifference':
					handle.goToDifference('next');
					break;
				case 'goToPreviousChange':
					handle.goToChange('previous');
					break;
				case 'goToPreviousDifference':
					handle.goToDifference('previous');
					break;
				case 'openSide':
					openSide(handle.modifiedIsCurrent() ? change.right : (change.left ?? change.right));
					break;
				case 'revert':
					return handle.ranges
						.revert()
						.then((outcome) => (outcome === 'reverted' ? COMPLETED : UNCHANGED));
				case 'showUnchanged':
					runOnDiff(handle, 'diffEditor.showAllUnchangedRegions');
					break;
				case 'swapSides':
					if (swapped === null) return SCOPE_CHANGED;
					contents?.swapSides(tabId, swapped);
					focusRequest.ask();
					break;
				case 'switchSide':
					runOnDiff(handle, 'diffEditor.switchSide');
					break;
				case 'toggleInlineView':
					changeDiffView({ renderSideBySide: !diffView.renderSideBySide });
					break;
				case 'toggleMoves':
					changeDiffView({ showMoves: !diffView.showMoves });
					break;
				case 'toggleUnchanged':
					changeDiffView({ hideUnchangedRegions: !diffView.hideUnchangedRegions });
					break;
				case 'toggleWhitespace':
					changeDiffView({ ignoreTrimWhitespace: !diffView.ignoreTrimWhitespace });
					break;
			}
			return COMPLETED;
		},
	);
	useEffect(() => {
		if (handle === null) return undefined;
		const registrations = Object.keys(COMMANDS)
			.filter(isDiffCommand)
			.map((command) => {
				const { category, title } = COMMANDS[command];
				return actionRuntime.register(
					actionScope,
					defineAction({
						category,
						execution: {
							concurrency: 'parallel',
							concurrencyKey: () => 'diff',
							mode: 'foreground',
						},
						getAvailability: ({ source }) => availability(command, source),
						handler: { execute: (context) => execute(command, context) },
						id: ACTION_IDS[command],
						input: noActionInput,
						title,
					}),
				);
			});
		const unsubscribe = handle.subscribeDifferences(() => actionRuntime.notifyChanged());
		return () => {
			unsubscribe();
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, availability, execute, handle]);
	// The buttons that toggle show what the device remembers.
	useEffect(() => actionRuntime.notifyChanged(), [actionRuntime, diffView]);
}
