import { fileOverlayMessages, sourceControlMessages } from '@orchbee/i18n';

import { FILE_OVERLAY_DIFF_ACTION_IDS } from '../../../../../../../../../../file-overlay-actions';
import type { FileTabTitleItem } from '../../../hooks/useFileTabTitleButtons';
import { MULTI_DIFF_ACTION_IDS } from './multi-diff-action-ids';

/** VS Code's buttons of a shown stash. */
export const STASH_TITLE_ITEMS = {
	apply: {
		actionId: MULTI_DIFF_ACTION_IDS.applyStash,
		icon: 'git-stash-apply',
		id: 'git.stashApplyEditor',
		input: undefined,
		label: sourceControlMessages.stashApplyEditor,
	},
	drop: {
		actionId: MULTI_DIFF_ACTION_IDS.dropStash,
		icon: 'trash',
		id: 'git.stashDropEditor',
		input: undefined,
		label: sourceControlMessages.stashDropEditor,
	},
} satisfies Record<string, FileTabTitleItem>;

/** VS Code's buttons of every multi-diff, but for the one that has a menu. */
export const MULTI_DIFF_TITLE_ITEMS = {
	collapseAll: {
		actionId: MULTI_DIFF_ACTION_IDS.collapseAll,
		icon: 'collapse-all',
		id: 'multiDiffEditor.collapseAll',
		input: undefined,
		label: fileOverlayMessages.collapseAllDiffs,
	},
	expandAll: {
		actionId: MULTI_DIFF_ACTION_IDS.expandAll,
		icon: 'expand-all',
		id: 'multiDiffEditor.expandAll',
		input: undefined,
		label: fileOverlayMessages.expandAllDiffs,
	},
	next: {
		actionId: FILE_OVERLAY_DIFF_ACTION_IDS.goToNextChange,
		icon: 'arrow-down',
		id: 'multiDiffEditor.goToNextChange',
		input: undefined,
		label: sourceControlMessages.goToNextChange,
	},
	previous: {
		actionId: FILE_OVERLAY_DIFF_ACTION_IDS.goToPreviousChange,
		icon: 'arrow-up',
		id: 'multiDiffEditor.goToPreviousChange',
		input: undefined,
		label: sourceControlMessages.goToPreviousChange,
	},
} satisfies Record<string, FileTabTitleItem>;
