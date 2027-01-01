import { useMemoizedFn } from '@orchbee/foundation/react';
import type { IntlShape } from '@orchbee/i18n';
import * as React from 'react';

import {
	WorkbenchAgentNotificationScheduler,
	type WorkbenchAgentNotificationCandidate,
} from '../model/WorkbenchAgentNotificationScheduler';
import type { WorkbenchAgentNavigationInput } from '../model/project-workbench-agent-overview';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAgentNotificationObserver } from '../types/workbench-agent-notification';
import type { WorkbenchAgentSource } from '../types/workbench-agent-observation';
import type { WorkbenchWorkspaceLocationSource } from '../types/workbench-workspace-location';
import { projectWorkbenchAgentNotification } from '../utils/projectWorkbenchAgentNotification';

interface UseWorkbenchAgentNotificationsOptions {
	readonly intl: IntlShape;
	/** Where the Workspaces stand, read as a notification is raised. */
	readonly locations: WorkbenchWorkspaceLocationSource | undefined;
	/** The machine that runs a terminal, or that holds a Workspace's files, by the ID of either. */
	readonly machineOf: (id: string) => string;
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	readonly observer: WorkbenchAgentNotificationObserver | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	/** The label a notification names its Session by, read as it is raised; null names none. */
	readonly session: () => string | null;
	readonly source: WorkbenchAgentSource | undefined;
}

/** Schedules this Client's Agent notifications and returns the paint witness that withholds them. */
export function useWorkbenchAgentNotifications({
	intl,
	locations,
	machineOf,
	navigateAgent,
	observer,
	projectWorkspaceRuntime,
	session,
	source,
}: UseWorkbenchAgentNotificationsOptions): WorkbenchAgentNotificationScheduler['painted'] {
	const deliver = useMemoizedFn((candidate: WorkbenchAgentNotificationCandidate): void => {
		const notification = projectWorkbenchAgentNotification({
			candidate,
			intl,
			locations,
			machineOf,
			navigateAgent,
			runtime: projectWorkspaceRuntime,
			session: session(),
		});
		if (notification !== null) observer?.observeAgentNotification(notification);
	});
	const scheduler = React.useMemo(
		() => new WorkbenchAgentNotificationScheduler(deliver),
		[deliver],
	);
	React.useEffect(() => {
		if (observer === undefined || source === undefined) return;
		const observe = () => scheduler.observe(source.getSnapshot());
		const unsubscribe = source.subscribe(observe);
		observe();
		return () => {
			unsubscribe();
			scheduler.reset();
		};
	}, [observer, scheduler, source]);
	return scheduler.painted;
}
