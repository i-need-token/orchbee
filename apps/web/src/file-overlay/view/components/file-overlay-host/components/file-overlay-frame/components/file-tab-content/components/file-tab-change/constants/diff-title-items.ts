import { fileOverlayMessages } from '@orchbee/i18n';

import { FILE_OVERLAY_DIFF_ACTION_IDS } from '../../../../../../../../../../file-overlay-actions';
import type { FileTabMenuItem } from '../../../hooks/useFileTabMenuCommands';
import type { FileTabTitleItem } from '../../../hooks/useFileTabTitleButtons';
import { DIFF_ACTION_IDS } from './diff-action-ids';

/** VS Code's buttons of every diff. */
export const DIFF_TITLE_ITEMS: readonly FileTabTitleItem[] = [
	{
		actionId: FILE_OVERLAY_DIFF_ACTION_IDS.goToPreviousChange,
		icon: 'arrow-up',
		id: 'workbench.action.compareEditor.previousChange',
		input: undefined,
		label: fileOverlayMessages.previousChange,
	},
	{
		actionId: FILE_OVERLAY_DIFF_ACTION_IDS.goToNextChange,
		icon: 'arrow-down',
		id: 'workbench.action.compareEditor.nextChange',
		input: undefined,
		label: fileOverlayMessages.nextChange,
	},
	{
		actionId: DIFF_ACTION_IDS.swapSides,
		icon: 'arrow-swap',
		id: 'workbench.action.compareEditor.swapSides',
		input: undefined,
		label: fileOverlayMessages.swapDiffSides,
	},
	{
		actionId: DIFF_ACTION_IDS.toggleWhitespace,
		icon: 'whitespace',
		id: 'toggle.diff.ignoreTrimWhitespace',
		input: undefined,
		label: fileOverlayMessages.showWhitespaceDifferences,
	},
	{
		actionId: DIFF_ACTION_IDS.toggleUnchanged,
		icon: 'map',
		id: 'diffEditor.toggleCollapseUnchangedRegions',
		input: undefined,
		label: fileOverlayMessages.toggleUnchangedRegions,
	},
];

/** The item of VS Code's `1_diff` group that follows the Diff View submenu. */
export const DIFF_VIEW_ITEMS: readonly FileTabMenuItem[] = [
	{
		actionId: DIFF_ACTION_IDS.toggleMoves,
		id: 'diffEditor.toggleShowMovedCodeBlocks',
		input: undefined,
		label: fileOverlayMessages.showMovedCodeBlocks,
	},
];

/** VS Code's `2_diff` group. */
export const ACCESSIBLE_VIEWER_ITEMS: readonly FileTabMenuItem[] = [
	{
		actionId: DIFF_ACTION_IDS.goToNextDifference,
		id: 'editor.action.accessibleDiffViewer.next',
		input: undefined,
		label: fileOverlayMessages.openAccessibleDiffViewer,
	},
];
