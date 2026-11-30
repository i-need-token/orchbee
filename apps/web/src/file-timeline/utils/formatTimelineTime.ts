import { fileTimelineMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import type { TimelineTime } from '../model/timeline-time';

/** How VS Code writes a relative time: short or in full words, and with “ago” or without. */
export type TimelineTimeForm = 'ago' | 'full' | 'full-ago' | 'short';

const MESSAGES: Readonly<Record<TimelineTimeForm, MessageDescriptor>> = {
	ago: fileTimelineMessages.timeAgo,
	full: fileTimelineMessages.timeFull,
	'full-ago': fileTimelineMessages.timeFullAgo,
	short: fileTimelineMessages.timeShort,
};

/** A moment relative to now, which VS Code writes short for one still to come. */
export function formatTimelineTime(
	intl: IntlShape,
	{ count, future, unit }: TimelineTime,
	form: TimelineTimeForm,
): string {
	if (!future) return intl.formatMessage(MESSAGES[form], { count, unit });
	const time = intl.formatMessage(fileTimelineMessages.timeShort, { count, unit });
	return intl.formatMessage(fileTimelineMessages.timeFuture, { time });
}
