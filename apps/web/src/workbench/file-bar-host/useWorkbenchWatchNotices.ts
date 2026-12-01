import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileRecordStorage, FileWorkspaceSession } from '../../file-session';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import { WorkbenchWatchNotices, type WorkbenchWatchAnswers } from './WorkbenchWatchNotices';

interface WorkbenchWatchNoticesOptions {
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	/** The session whose files the window shows; null while it shows none. */
	readonly session: FileWorkspaceSession | null;
	/** Where Don't Show Again is kept; without it the answer lasts for the run. */
	readonly storage: FileRecordStorage | undefined;
}

/**
 * Warns while the files the window shows are not all watched for changes, and remembers what was
 * answered for as long as the caller stays.
 */
export function useWorkbenchWatchNotices({
	notifications,
	session,
	storage,
}: WorkbenchWatchNoticesOptions): void {
	const intl = useOrchbeeIntl();
	const currentIntl = useMemoizedFn(() => intl);
	const [answers] = React.useState<WorkbenchWatchAnswers>(() => new Map());
	React.useEffect(() => {
		if (session === null) return undefined;
		const notices = new WorkbenchWatchNotices({
			answers,
			intl: currentIntl,
			notifications,
			session,
			storage,
		});
		return () => notices.dispose();
	}, [answers, currentIntl, notifications, session, storage]);
}
