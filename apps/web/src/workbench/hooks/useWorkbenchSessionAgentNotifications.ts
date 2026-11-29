import { useMemoizedFn } from '@orchbee/foundation/react';
import { sessionSwitcherMessages, type IntlShape } from '@orchbee/i18n';
import * as React from 'react';

import {
	WorkbenchSessionAgentNotifications,
	type WorkbenchSessionAgentCandidate,
} from '../model/WorkbenchSessionAgentNotifications';
import { sessionLabel } from '../model/workbench-session-rows';
import type { WorkbenchAgentNotificationObserver } from '../types/workbench-agent-notification';
import type { WorkbenchSessions } from '../types/workbench-sessions';
import { projectWorkbenchSessionAgentNotification } from '../utils/projectWorkbenchSessionAgentNotification';

interface UseWorkbenchSessionAgentNotificationsOptions {
	readonly intl: IntlShape;
	readonly observer: WorkbenchAgentNotificationObserver | undefined;
	readonly sessions: WorkbenchSessions | undefined;
}

/**
 * Raises this Client's notifications about the Agents of this computer's Sessions in the
 * background, as the TUI raises them; activating one shows that Session at the Agent's terminal.
 */
export function useWorkbenchSessionAgentNotifications({
	intl,
	observer,
	sessions,
}: UseWorkbenchSessionAgentNotificationsOptions): void {
	const deliver = useMemoizedFn((candidate: WorkbenchSessionAgentCandidate): void => {
		if (observer === undefined || sessions === undefined) return;
		observer.observeAgentNotification(
			projectWorkbenchSessionAgentNotification({
				candidate,
				intl,
				session: sessionLabel(
					candidate.session,
					intl.formatMessage(sessionSwitcherMessages.defaultLabel),
				),
				switchTo: sessions.switchTo,
			}),
		);
	});
	const notifications = React.useMemo(
		() => new WorkbenchSessionAgentNotifications(deliver),
		[deliver],
	);
	React.useEffect(() => {
		if (observer === undefined || sessions === undefined) return;
		const observe = () => notifications.observe(sessions.getSnapshot());
		const unsubscribe = sessions.subscribe(observe);
		observe();
		return () => {
			unsubscribe();
			notifications.reset();
		};
	}, [notifications, observer, sessions]);
}
