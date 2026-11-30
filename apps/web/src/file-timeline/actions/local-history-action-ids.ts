import { FILE_OVERLAY_LOCAL_HISTORY_ACTION_IDS } from '../../file-overlay';

/**
 * Local history's commands of the whole window, which the Workbench registers while the Workspace it
 * shows keeps local history.
 */
export const LOCAL_HISTORY_ACTION_IDS = {
	findEntry: 'file-timeline.local-history.find-entry',
	restore: FILE_OVERLAY_LOCAL_HISTORY_ACTION_IDS.restore,
} as const;
