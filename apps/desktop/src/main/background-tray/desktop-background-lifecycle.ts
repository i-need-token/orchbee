/**
 * How Desktop keeps running without its window: an icon that shows from start until quit, in the
 * notification area on Windows and in the menu bar on macOS, and a window that hides on close while
 * terminals run.
 *
 * On Windows the last terminal ending while the window is hidden quits Desktop; on macOS it closes
 * the hidden window instead, and Desktop stays in the Dock, as every macOS application does. Nothing
 * intercepts a close once the application is quitting, a development rebuild restarts it, or the
 * operating system ends the person's session, so Desktop never holds up a quit, a restart, logoff,
 * or shutdown.
 *
 * Quit All, the Stop All Sessions and Quit… item of the icon's menu and the macOS application menu,
 * stops every Session and then quits, but only once the person confirms it, unsaved edits hold it
 * no longer and every stop has completed; a stop that fails shows the window with each Session that
 * did not stop and why, and nothing quits. Where the build offers the Session switcher, the icon
 * follows the window's Session: its tooltip names that Session while two or more exist.
 *
 * Invariants: a hidden window has terminals running, or a Quit All stopping or reporting its
 * failure, unless the application is ending; the icon shows until the application quits, so a
 * hidden window always has an icon to reopen it from.
 */
import type { DesktopBackgroundStatusSummary } from '@orchbee/desktop-client-protocol';

/**
 * The window as Main last saw it; `absent` before the first one shows, after it closes, and from the
 * moment Main closes a hidden window that nothing is left to reopen for.
 */
type DesktopBackgroundWindow = 'absent' | 'hidden' | 'shown';

/**
 * `quitting` covers every quit, including the development runtime's restart after a rebuild, and ends
 * only when unsaved edits hold that quit; `session-ending` is Windows logging off or shutting down,
 * and never returns to `none`.
 */
type DesktopBackgroundEnding = 'none' | 'quitting' | 'session-ending';

/** Why a Quit All left a Session running, as its report names it. */
export type DesktopQuitAllFailureReason =
	| 'busy'
	| 'not-sent'
	| 'refused'
	| 'stop-failed'
	| 'unconfirmed'
	| 'unmanaged';

/**
 * A Session a Quit All did not stop: its label, or null where the stop named only one Session, and
 * why.
 */
export interface DesktopQuitAllFailure {
	readonly reason: DesktopQuitAllFailureReason;
	readonly session: string | null;
}

/**
 * Quit All's progress: `confirming` while the person decides, `asking` while the page asks about
 * unsaved edits, `stopping` from then until every Session's stop completes or one fails, and
 * `failed` while the shown window reports why.
 */
type DesktopQuitAll =
	| { readonly kind: 'asking' }
	| { readonly kind: 'confirming' }
	| { readonly kind: 'failed' }
	| { readonly kind: 'idle' }
	| { readonly kind: 'stopping' };

/**
 * What Desktop does once a hidden window has nothing left to reopen for: Windows quits, because the
 * icon is all that would remain; macOS closes the window and stays in the Dock.
 */
export type DesktopBackgroundRelease = 'close-window' | 'quit';

/**
 * This computer's Sessions where the build offers the Session switcher, as the Sessions' list last
 * read them: the window's Session as the icon follows it, and what Quit All would stop.
 */
export interface DesktopBackgroundSwitcher {
	/** The terminals of the running Sessions the window does not show, as their Servers count them. */
	readonly backgroundTerminals: number;
	/** The Agents working in those Sessions. */
	readonly backgroundWorkingAgents: number;
	/**
	 * The window's Session's label while two or more Sessions exist, or null, when the tooltip names
	 * none.
	 */
	readonly label: string | null;
	/** How many Sessions read as running, starting or stopping, the window's included. */
	readonly running: number;
}

export interface DesktopBackgroundState {
	readonly ending: DesktopBackgroundEnding;
	/** Whether the one-time notice that Orchbee keeps running has been shown, in this or an earlier run. */
	readonly noticeShown: boolean;
	readonly quitAll: DesktopQuitAll;
	readonly release: DesktopBackgroundRelease;
	/** The page's latest summary; all zero until it reports one. */
	readonly summary: DesktopBackgroundStatusSummary;
	/**
	 * This computer's Sessions while the window offers the Session switcher: null until the Sessions'
	 * process has started, and after it ends.
	 */
	readonly switcher: DesktopBackgroundSwitcher | null;
	readonly window: DesktopBackgroundWindow;
}

export type DesktopBackgroundEvent =
	/** The person closed the window: its close button, the taskbar, or `Alt+F4`. */
	| { readonly kind: 'close-requested' }
	| { readonly kind: 'notice-shown' }
	/** The person chose Quit All from the icon's menu, the application menu, or a terminal. */
	| { readonly kind: 'quit-all-requested' }
	/** The person declined it, or its question about unsaved edits. */
	| { readonly kind: 'quit-all-cancelled' }
	| { readonly kind: 'quit-all-confirmed' }
	/** No unsaved edit holds the stop, or the person let them go or saved them. */
	| { readonly kind: 'quit-all-let' }
	/** Every Session's stop completed. */
	| { readonly kind: 'quit-all-stopped' }
	/** At least one Session did not stop: each that did not, and why. */
	| { readonly kind: 'quit-all-failed'; readonly failures: readonly DesktopQuitAllFailure[] }
	/** The person dismissed the failure report. */
	| { readonly kind: 'quit-all-failure-dismissed' }
	/** Unsaved edits hold a quit, which returns as another once the person lets it go ahead. */
	| { readonly kind: 'quit-held' }
	| { readonly kind: 'quit-requested' }
	/** Windows asked whether its session may end, or said it is ending. */
	| { readonly kind: 'session-ending' }
	| { readonly kind: 'summary-changed'; readonly summary: DesktopBackgroundStatusSummary }
	/**
	 * The Session switcher became offered or withdrawn, the window's Session or its label changed, or
	 * the Sessions' list read them again.
	 */
	| { readonly kind: 'switcher-changed'; readonly switcher: DesktopBackgroundSwitcher | null }
	| { readonly kind: 'window-closed' }
	/** The window showed, however it was asked to: the icon, another start, a notification. */
	| { readonly kind: 'window-shown' };

type DesktopBackgroundCommand =
	/** Ask the page about unsaved edits, which nothing can save once its Session has stopped. */
	| { readonly kind: 'ask-to-leave' }
	/** Ask the person to confirm Quit All, counting the terminals and Agents it stops. */
	| { readonly kind: 'confirm-quit-all' }
	/** Close the hidden window, which nothing is left to reopen for; Desktop keeps running. */
	| { readonly kind: 'close-window' }
	/** Cancel the close in progress and hide the window. */
	| { readonly kind: 'hide-window' }
	| { readonly kind: 'quit' }
	/** Persist that the notice has been shown, so later runs do not show it again. */
	| { readonly kind: 'record-notice' }
	/** Show the window and report which Sessions Quit All left running, and why. */
	| {
			readonly kind: 'report-quit-all-failure';
			readonly failures: readonly DesktopQuitAllFailure[];
	  }
	| { readonly kind: 'show-notice' }
	/** Desktop stays after all, so a later quit asks about unsaved edits again. */
	| { readonly kind: 'stay' }
	/** Stop every Session; the completion of all or a failure returns as an event. */
	| { readonly kind: 'stop-sessions' };

export interface DesktopBackgroundTransition {
	readonly commands: readonly DesktopBackgroundCommand[];
	readonly state: DesktopBackgroundState;
}

/** The Agent state the icon marks, most urgent first; `none` marks nothing. */
export type DesktopTrayStatus = 'attention' | 'done' | 'failed' | 'none';

/**
 * What the icon's menu offers besides Open Orchbee, which it always offers; the macOS application
 * menu's Stop All Sessions and Quit… and Open Orchbee follow it.
 */
export interface DesktopBackgroundMenuView {
	readonly agents: Readonly<DesktopBackgroundStatusSummary['attentionAgents']>;
	/** Whether Quit Orchbee is offered; not while Quit All stops the Sessions. */
	readonly quit: boolean;
	/**
	 * Whether Quit All can be asked for: a window is open, a Session runs, the application is not
	 * ending, and no Quit All is under way. A Session runs while the page reports running terminals
	 * or the Sessions' list reads one as running, starting or stopping.
	 */
	readonly quitAll: boolean;
	readonly stopping: boolean;
	/** Whether a window shows; the macOS Window menu offers Open Orchbee only while none does. */
	readonly windowShown: boolean;
}

export interface DesktopTrayView {
	readonly menu: DesktopBackgroundMenuView;
	readonly sessionLabel: string | null;
	/** The Agent state the image marks; none while Quit All stops the Sessions. */
	readonly status: DesktopTrayStatus;
}

/** What Quit All's confirmation counts: every running terminal and the Agents working in them. */
export interface DesktopQuitAllCounts {
	readonly agents: number;
	readonly terminals: number;
}

const EMPTY_SUMMARY: DesktopBackgroundStatusSummary = {
	attentionAgents: [],
	hasUnseenCompletion: false,
	runningTerminals: 0,
	workingAgents: 0,
};

export function createDesktopBackgroundState(
	noticeShown: boolean,
	release: DesktopBackgroundRelease,
): DesktopBackgroundState {
	return {
		ending: 'none',
		noticeShown,
		quitAll: { kind: 'idle' },
		release,
		summary: EMPTY_SUMMARY,
		switcher: null,
		window: 'absent',
	};
}

export function transitionDesktopBackground(
	state: DesktopBackgroundState,
	event: DesktopBackgroundEvent,
): DesktopBackgroundTransition {
	switch (event.kind) {
		case 'close-requested': {
			// A close while quitting or ending the session always proceeds, and so does one with
			// nothing left running, which quits as a close always has.
			if (
				state.ending !== 'none' ||
				state.window !== 'shown' ||
				state.summary.runningTerminals === 0
			) {
				return unchanged(state);
			}
			return {
				commands: state.noticeShown
					? [{ kind: 'hide-window' }]
					: [{ kind: 'hide-window' }, { kind: 'show-notice' }],
				state: { ...state, window: 'hidden' },
			};
		}
		case 'notice-shown':
			return state.noticeShown
				? unchanged(state)
				: { commands: [{ kind: 'record-notice' }], state: { ...state, noticeShown: true } };
		case 'quit-all-requested':
			return state.ending === 'none' && state.quitAll.kind === 'idle'
				? {
						commands: [{ kind: 'confirm-quit-all' }],
						state: { ...state, quitAll: { kind: 'confirming' } },
					}
				: unchanged(state);
		case 'quit-all-cancelled':
			return state.quitAll.kind === 'confirming' || state.quitAll.kind === 'asking'
				? { commands: [], state: { ...state, quitAll: { kind: 'idle' } } }
				: unchanged(state);
		case 'quit-all-confirmed':
			if (state.quitAll.kind !== 'confirming') return unchanged(state);
			// A quit, or the end of the person's session, while they decided has settled it already.
			return state.ending === 'none'
				? {
						commands: [{ kind: 'ask-to-leave' }],
						state: { ...state, quitAll: { kind: 'asking' } },
					}
				: { commands: [], state: { ...state, quitAll: { kind: 'idle' } } };
		case 'quit-all-let':
			if (state.quitAll.kind !== 'asking') return unchanged(state);
			return state.ending === 'none'
				? {
						commands: [{ kind: 'stop-sessions' }],
						state: { ...state, quitAll: { kind: 'stopping' } },
					}
				: { commands: [], state: { ...state, quitAll: { kind: 'idle' } } };
		case 'quit-all-stopped':
			if (state.quitAll.kind !== 'stopping' || state.ending !== 'none') return unchanged(state);
			return { commands: [{ kind: 'quit' }], state: { ...state, ending: 'quitting' } };
		case 'quit-all-failed':
			if (state.quitAll.kind !== 'stopping' || state.ending !== 'none') return unchanged(state);
			return {
				commands: [{ kind: 'stay' }, { kind: 'report-quit-all-failure', failures: event.failures }],
				state: { ...state, quitAll: { kind: 'failed' } },
			};
		case 'quit-all-failure-dismissed': {
			if (state.quitAll.kind !== 'failed') return unchanged(state);
			const next: DesktopBackgroundState = { ...state, quitAll: { kind: 'idle' } };
			// The report shows over the window; if the window stayed hidden and no terminal runs, the
			// window has nothing left to reopen for, as when the last terminal ends.
			return state.ending === 'none' && state.window === 'hidden' && !hasRunningTerminals(next)
				? releaseHiddenWindow(next)
				: { commands: [], state: next };
		}
		case 'quit-held':
			// The stop that a held quit followed has completed, so a later Quit All starts over.
			return state.ending === 'quitting'
				? { commands: [], state: { ...state, ending: 'none', quitAll: { kind: 'idle' } } }
				: unchanged(state);
		case 'quit-requested':
			return state.ending === 'none'
				? { commands: [], state: { ...state, ending: 'quitting' } }
				: unchanged(state);
		case 'session-ending':
			return { commands: [], state: { ...state, ending: 'session-ending' } };
		case 'summary-changed': {
			const next = { ...state, summary: event.summary };
			// The last terminal ended while the window was hidden: nothing remains to reopen. A Quit
			// All that is stopping the Sessions ends every terminal first and quits only once every
			// stop completes; one that failed leaves Desktop running.
			if (
				state.ending === 'none' &&
				state.window === 'hidden' &&
				!hasRunningTerminals(next) &&
				!quitAllUnderWay(state)
			) {
				return releaseHiddenWindow(next);
			}
			return { commands: [], state: next };
		}
		case 'switcher-changed':
			return { commands: [], state: { ...state, switcher: event.switcher } };
		case 'window-closed':
			return { commands: [], state: { ...state, window: 'absent' } };
		case 'window-shown':
			return { commands: [], state: { ...state, window: 'shown' } };
	}
}

/**
 * What the icon shows, in the notification area on Windows and the menu bar on macOS, whether or not
 * a window shows; null once the application is quitting, when the icon goes. The end of the person's
 * session keeps it, so Desktop stays reachable if another program cancels that end.
 */
export function projectDesktopTray(state: DesktopBackgroundState): DesktopTrayView | null {
	if (state.ending === 'quitting') return null;
	const menu = projectDesktopBackgroundMenu(state);
	const hasUnseenCompletion =
		!menu.stopping && state.window !== 'absent' && state.summary.hasUnseenCompletion;
	return {
		menu,
		sessionLabel: state.switcher?.label ?? null,
		status: agentStatus(menu.agents, hasUnseenCompletion),
	};
}

/** What the icon's menu offers; the macOS application menu's Open Orchbee and Quit All follow it. */
export function projectDesktopBackgroundMenu(
	state: DesktopBackgroundState,
): DesktopBackgroundMenuView {
	const stopping = state.quitAll.kind === 'stopping';
	const reporting = state.window !== 'absent';
	return {
		agents: reporting && !stopping ? state.summary.attentionAgents : [],
		quit: !stopping,
		quitAll:
			reporting &&
			state.ending === 'none' &&
			state.quitAll.kind === 'idle' &&
			(hasRunningTerminals(state) || (state.switcher?.running ?? 0) > 0),
		stopping,
		windowShown: state.window === 'shown',
	};
}

/**
 * What Quit All stops, as its confirmation counts it: the window's Session as its page reports it,
 * and the Sessions in the background as the Sessions' list last read them.
 */
export function countDesktopQuitAll(state: DesktopBackgroundState): DesktopQuitAllCounts {
	return {
		agents: state.summary.workingAgents + (state.switcher?.backgroundWorkingAgents ?? 0),
		terminals: state.summary.runningTerminals + (state.switcher?.backgroundTerminals ?? 0),
	};
}

/** The status mark follows the most urgent Agent, then a completion awaiting acknowledgement. */
function agentStatus(
	agents: DesktopBackgroundMenuView['agents'],
	hasUnseenCompletion: boolean,
): DesktopTrayStatus {
	if (agents.some(({ state }) => state === 'error')) return 'failed';
	if (agents.length > 0) return 'attention';
	return hasUnseenCompletion ? 'done' : 'none';
}

function hasRunningTerminals(state: DesktopBackgroundState): boolean {
	return state.summary.runningTerminals > 0;
}

/** Whether a confirmed Quit All is stopping the Sessions or reporting why it could not. */
function quitAllUnderWay(state: DesktopBackgroundState): boolean {
	return state.quitAll.kind === 'stopping' || state.quitAll.kind === 'failed';
}

/** Ends a hidden window that nothing is left to reopen for, as the platform's release says. */
function releaseHiddenWindow(state: DesktopBackgroundState): DesktopBackgroundTransition {
	return state.release === 'quit'
		? { commands: [{ kind: 'quit' }], state: { ...state, ending: 'quitting' } }
		: { commands: [{ kind: 'close-window' }], state: { ...state, window: 'absent' } };
}

function unchanged(state: DesktopBackgroundState): DesktopBackgroundTransition {
	return { commands: [], state };
}
