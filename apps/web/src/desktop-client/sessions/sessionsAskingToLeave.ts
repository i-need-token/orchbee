import type { DesktopLeaveQuestion } from '../../file-session';
import type { WorkbenchSessionChangeAnswer, WorkbenchSessions } from '../../workbench';

const CANCELLED: WorkbenchSessionChangeAnswer = Object.freeze({
	outcome: 'cancelled',
	reason: null,
});

/** What the window asks, and of its web pages, before it leaves the Session it shows. */
interface DesktopSessionLeaving {
	/** Asks the person about what leaving would lose, and answers whether the window may leave. */
	readonly ask: (question: DesktopLeaveQuestion) => Promise<boolean>;
	/**
	 * Runs the leave check of every web page the window runs: resolves those that ask before they are
	 * left, while the others unload.
	 */
	readonly leavePages: () => Promise<readonly string[]>;
	/** Loads the pages the leave check unloaded again at once, as the window stays after all. */
	readonly stay: () => void;
}

/**
 * This computer's Sessions, asking about unsaved edits before the window leaves the Session it shows:
 * before a switch to another, and before that Session is stopped or deleted, after which nothing could
 * be saved. Once such a stop or deletion is done the window has left, so what follows asks nothing
 * about edits. A switch first runs the leave check of every web page the window runs, as Chrome does
 * before it quits, since another Session's document ends them: the question also names the pages
 * that ask before they are left, and the window stays where the person cancels it.
 */
export function sessionsAskingToLeave(
	sessions: WorkbenchSessions,
	leaving: DesktopSessionLeaving,
): WorkbenchSessions {
	let left = false;
	/** Whether the window shows `name`; letter case does not tell Sessions apart. */
	const shows = (name: string): boolean =>
		sessions.getSnapshot()?.current.toLowerCase() === name.toLowerCase();
	/** Whether the window may show another Session, its pages' leave checks run. */
	const leaveForAnother = async (): Promise<boolean> => {
		const pages = await leaving.leavePages();
		if (left && pages.length === 0) return true;
		const proceed = await leaving.ask({ pages, work: !left });
		if (!proceed) leaving.stay();
		return proceed;
	};
	return {
		change: async (change) => {
			if ((change.kind !== 'stop' && change.kind !== 'delete') || !shows(change.name)) {
				return sessions.change(change);
			}
			if (!left && !(await leaving.ask({ pages: [], work: true }))) return CANCELLED;
			const answer = await sessions.change(change);
			if (answer.outcome === 'done') left = true;
			return answer;
		},
		getSnapshot: sessions.getSnapshot,
		refresh: sessions.refresh,
		subscribe: sessions.subscribe,
		switchTo: (name, presentationId) => {
			if (shows(name)) {
				sessions.switchTo(name, presentationId);
				return;
			}
			void leaveForAnother().then((proceed) => {
				if (proceed) sessions.switchTo(name, presentationId);
			});
		},
	};
}
