import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileWorkspaceSession } from '../../file-session';
import type { LocalHistoryCommands } from '../local-history/LocalHistoryCommands';
import { LocalHistoryTimelineSource } from '../local-history/LocalHistoryTimelineSource';
import type { TimelineSource } from '../types/timeline';

/** A session's sources for the window's locale: its local history, then the others given. */
export function useTimelineSources(
	session: FileWorkspaceSession | null,
	commands: LocalHistoryCommands,
	others: readonly TimelineSource[],
): readonly TimelineSource[] {
	const intl = useOrchbeeIntl();
	return React.useMemo(
		() =>
			session === null
				? []
				: [new LocalHistoryTimelineSource({ commands, intl, session }), ...others],
		[commands, intl, others, session],
	);
}
