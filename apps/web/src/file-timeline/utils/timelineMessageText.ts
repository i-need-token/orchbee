import { fileTimelineMessages, type IntlShape } from '@orchbee/i18n';

import type { TimelineMessage } from '../model/TimelineModel';
import type { TimelineTarget } from '../types/timeline';
import { timelineTargetName } from './timelineTargetName';

const MESSAGES = {
	'all-filtered': fileTimelineMessages.allFiltered,
	'no-filtered': fileTimelineMessages.noFiltered,
	'no-information': fileTimelineMessages.noInformation,
	'no-local-history': fileTimelineMessages.noLocalHistory,
} as const;

/**
 * What the section says in place of items, as VS Code words it; an empty timeline also says when the
 * Workspace holds no Git repository.
 */
export function timelineMessageText(
	intl: IntlShape,
	message: TimelineMessage,
	target: TimelineTarget | null,
	hasRepositories: boolean,
): string {
	if (message === 'no-target' || target === null) {
		return intl.formatMessage(fileTimelineMessages.noTarget);
	}
	if (message === 'loading') {
		return target.kind === 'workspace'
			? intl.formatMessage(fileTimelineMessages.loadingWorkspace)
			: intl.formatMessage(fileTimelineMessages.loading, {
					name: timelineTargetName(intl, target),
				});
	}
	const text = intl.formatMessage(MESSAGES[message]);
	return hasRepositories
		? text
		: intl.formatMessage(fileTimelineMessages.withoutSourceControl, { message: text });
}
