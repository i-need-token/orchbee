import type { WorkbenchSessionChangeAnswer, WorkbenchSessions } from '../../workbench';

const CANCELLED: WorkbenchSessionChangeAnswer = Object.freeze({
	outcome: 'cancelled',
	reason: null,
});

/**
 * This computer's Sessions, asking about unsaved edits before the window leaves the Session it shows:
 * before a switch to another, and before that Session is stopped or deleted, after which nothing could
 * be saved. Once such a stop or deletion is done the window has left, so what follows asks nothing.
 */
export function sessionsAskingToLeave(
	sessions: WorkbenchSessions,
	askToLeave: () => Promise<boolean>,
): WorkbenchSessions {
	let left = false;
	/** Whether the window shows `name`; letter case does not tell Sessions apart. */
	const shows = (name: string): boolean =>
		sessions.getSnapshot()?.current.toLowerCase() === name.toLowerCase();
	return {
		change: async (change) => {
			if ((change.kind !== 'stop' && change.kind !== 'delete') || !shows(change.name)) {
				return sessions.change(change);
			}
			if (!left && !(await askToLeave())) return CANCELLED;
			const answer = await sessions.change(change);
			if (answer.outcome === 'done') left = true;
			return answer;
		},
		getSnapshot: sessions.getSnapshot,
		refresh: sessions.refresh,
		subscribe: sessions.subscribe,
		switchTo: (name, presentationId) => {
			if (left || shows(name)) {
				sessions.switchTo(name, presentationId);
				return;
			}
			void askToLeave().then((proceed) => {
				if (proceed) sessions.switchTo(name, presentationId);
			});
		},
	};
}
