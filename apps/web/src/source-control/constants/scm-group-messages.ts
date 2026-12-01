import { sourceControlMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { ScmGroupId } from '../model/scm-resource';

/** What each group of changes is called. */
export const SCM_GROUP_MESSAGES = {
	index: sourceControlMessages.groupIndex,
	merge: sourceControlMessages.groupMerge,
	workingTree: sourceControlMessages.groupWorkingTree,
} as const satisfies Record<ScmGroupId, MessageDescriptor>;
