import type { DesktopBackgroundStatusSummary } from '@orchbee/desktop-client-protocol';

import type { ServerWorkbenchSession } from '../../workbench-client';
import type { DesktopBackgroundStatusClient } from './DesktopBackgroundStatusClient';

interface BindDesktopBackgroundStatusOptions {
	readonly client: Pick<DesktopBackgroundStatusClient, 'report'>;
	readonly session: Pick<ServerWorkbenchSession, 'onEnded'>;
	readonly source: {
		status(): DesktopBackgroundStatusSummary;
		subscribe(listener: () => void): () => void;
	};
}

const ENDED_SUMMARY: DesktopBackgroundStatusSummary = {
	attentionAgents: [],
	hasUnseenCompletion: false,
	runningTerminals: 0,
	workingAgents: 0,
};

/**
 * Reports the window's terminals and Agents to Main whenever they change, the changes of one task
 * merged into one report. A Session that ended leaves nothing running here, so it reports none.
 * Returns what stops reporting.
 */
export function bindDesktopBackgroundStatus({
	client,
	session,
	source,
}: BindDesktopBackgroundStatusOptions): () => void {
	let scheduled = false;
	let stopped = false;
	const report = (): void => {
		scheduled = false;
		if (stopped) return;
		client.report(source.status());
	};
	const schedule = (): void => {
		if (scheduled || stopped) return;
		scheduled = true;
		queueMicrotask(report);
	};
	let unsubscribe: (() => void) | undefined;
	const stop = (): void => {
		if (stopped) return;
		stopped = true;
		unsubscribe?.();
		stopEnd();
	};
	// A Session that has already ended reports it at once.
	const stopEnd = session.onEnded(() => {
		stopped = true;
		unsubscribe?.();
		client.report(ENDED_SUMMARY);
	});
	if (stopped) return stopEnd;
	unsubscribe = source.subscribe(schedule);
	schedule();
	return stop;
}
