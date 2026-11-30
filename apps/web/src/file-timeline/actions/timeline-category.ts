import { fileTimelineMessages } from '@orchbee/i18n';

/** Where the timeline's own commands sit, such as Refresh. */
export const TIMELINE_CATEGORY = { id: 'file-timeline', title: fileTimelineMessages.title };

/** Where the commands on local history sit, as VS Code's category names them. */
export const LOCAL_HISTORY_CATEGORY = {
	id: 'local-history',
	title: fileTimelineMessages.localHistory,
};
