import { sourceControlMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { ScmIncomingStatus } from '../model/ScmIncomingChanges';

interface ScmIncomingMark {
	readonly letter: string;
	readonly tooltip: MessageDescriptor;
}

/** VS Code's mark of a path its upstream changed, which has no color. */
export const SCM_INCOMING_MARKS = {
	added: { letter: '↓A', tooltip: sourceControlMessages.incomingAdded },
	deleted: { letter: '↓D', tooltip: sourceControlMessages.incomingDeleted },
	modified: { letter: '↓M', tooltip: sourceControlMessages.incomingModified },
	renamed: { letter: '↓R', tooltip: sourceControlMessages.incomingRenamed },
} as const satisfies Record<ScmIncomingStatus, ScmIncomingMark>;
