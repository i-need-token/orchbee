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
 * Quit All, the Stop Session… item of the icon's menu and the macOS application menu, stops the
 * Session and then quits,
 * but only once the person confirms it, unsaved edits hold it no longer and the stop has completed;
 * a stop that fails shows the window with the reason and nothing quits. Where the build offers the
 * Session switcher, the icon follows the window's Session: its tooltip names that Session
 * while two or more exist, and a completed stop ends only that Session: Desktop, its icon and its
 * window stay, shown or hidden, the window showing the stopped Session, so the person's other
 * Sessions go on notifying.
 *
 * Invariants: a hidden window has terminals running, a Quit All stopping or reporting its failure,
 * or the Session a Quit All stopped, unless the application is ending; the icon shows until the
 * application quits, so a hidden window always has an icon to reopen it from.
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

/** Why a Quit All left Desktop running, as its report names it. */
export type DesktopQuitAllFailure =
	| 'busy'
	| 'not-sent'
	| 'refused'
	| 'stop-failed'
	| 'unconfirmed'
	| 'unmanaged';

/**
 * Quit All's progress: `confirming` while the person decides, `asking` while the page asks about
 * unsaved edits, `stopping` from then until the Session's stop completes or fails, and `failed` while
 * the shown window reports why.
 */
type DesktopQuitAll =
	| { readonly kind: 'asking' }
	| { readonly kind: 'confirming' }
	| { readonly kind: 'failed'; readonly reason: DesktopQuitAllFailure }
	| { readonly kind: 'idle' }
	| { readonly kind: 'stopping' };

/**
 * What Desktop does once a hidden window has nothing left to reopen for: Windows quits, because the
 * icon is all that would remain; macOS closes the window and stays in the Dock.
 */
export type DesktopBackgroundRelease = 'close-window' | 'quit';

/**
 * The window's Session as the icon follows it where the build offers the Session switcher: its
 * label, while two or more Sessions exist, or null, when the tooltip names none.
 */
export interface DesktopBackgroundSwitcher {
	readonly label: string | null;
}

export interface DesktopBackgroundState {
	readonly ending: DesktopBackgroundEnding;
	/** Whether the one-time notice that Orchbee keeps running has been shown, in this or an earlier run. */
	readonly noticeShown: boolean;
	readonly quitAll: DesktopQuitAll;
	readonly release: DesktopBackgroundRelease;
	/**
	 * Whether the window shows the Session a Quit All stopped where the build offers the Session
	 * switcher; nothing ends the window for it until that Session runs terminals again.
	 */
	readonly stopped: boolean;
	/** The page's latest summary; all zero until it reports one. */
	readonly summary: DesktopBackgroundStatusSummary;
	/**
	 * The window's Session while the build offers the Session switcher; null in a release, and until
	 * the Sessions' process says the build offers it.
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
	/** The Session's stop completed. */
	| { readonly kind: 'quit-all-stopped' }
	/** The Session's stop failed. */
	| { readonly kind: 'quit-all-failed'; readonly reason: DesktopQuitAllFailure }
	/** The person dismissed the failure report. */
	| { readonly kind: 'quit-all-failure-dismissed' }
	/** Unsaved edits hold a quit, which returns as another once the person lets it go ahead. */
	| { readonly kind: 'quit-held' }
	| { readonly kind: 'quit-requested' }
	/** Windows asked whether its session may end, or said it is ending. */
	| { readonly kind: 'session-ending' }
	| { readonly kind: 'summary-changed'; readonly summary: DesktopBackgroundStatusSummary }
	/** The Session switcher became offered or withdrawn, or the window's Session or its label changed. */
	| { readonly kind: 'switcher-changed'; readonly switcher: DesktopBackgroundSwitcher | null }
	| { readonly kind: 'window-closed' }
	/** The window showed, however it was asked to: the icon, another start, a notification. */
	| { readonly kind: 'window-shown' };

type DesktopBackgroundCommand =
	/** Ask the page about unsaved edits, which nothing can save once the Session has stopped. */
	| { readonly kind: 'ask-to-leave' }
	/** Ask the person to confirm Quit All, naming the terminals and Agents it stops. */
	| { readonly kind: 'confirm-quit-all' }
	/** Close the hidden window, which nothing is left to reopen for; Desktop keeps running. */
	| { readonly kind: 'close-window' }
	/** Cancel the close in progress and hide the window. */
	| { readonly kind: 'hide-window' }
	| { readonly kind: 'quit' }
	/** Persist that the notice has been shown, so later runs do not show it again. */
	| { readonly kind: 'record-notice' }
	/** Show the window and report why Quit All left Desktop running. */
	| { readonly kind: 'report-quit-all-failure'; readonly reason: DesktopQuitAllFailure }
	| { readonly kind: 'show-notice' }
	/** Desktop stays after all, so a later quit asks about unsaved edits again. */
	| { readonly kind: 'stay' }
	/** Stop the Session; its completion or failure returns as an event. */
	| { readonly kind: 'stop-session' };

export interface DesktopBackgroundTransition {
	readonly commands: readonly DesktopBackgroundCommand[];
	readonly state: DesktopBackgroundState;
}

/** The Agent state the icon marks, most urgent first; `none` marks nothing. */
export type DesktopTrayStatus = 'attention' | 'done' | 'failed' | 'none';

/**
 * What the icon's menu offers besides Open Orchbee, which it always offers; the macOS application
 * menu's Quit All… and Open Orchbee follow it.
 */
export interface DesktopBackgroundMenuView {
	readonly agents: Readonly<DesktopBackgroundStatusSummary['attentionAgents']>;
	/** Whether Quit Orchbee is offered; not while Quit All stops the Session. */
	readonly quit: boolean;
	/**
	 * Whether Quit All can be asked for: a window's page reports running terminals, the application
	 * is not ending, and no Quit All is under way.
	 */
	readonly quitAll: boolean;
	readonly stopping: boolean;
	/** Whether a window shows; the macOS Window menu offers Open Orchbee only while none does. */
	readonly windowShown: boolean;
}

export interface DesktopTrayView {
	readonly menu: DesktopBackgroundMenuView;
	readonly sessionLabel: string | null;
	/** The Agent state the image marks; none while Quit All stops the Session. */
	readonly status: DesktopTrayStatus;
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
		stopped: false,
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
						commands: [{ kind: 'stop-session' }],
						state: { ...state, quitAll: { kind: 'stopping' } },
					}
				: { commands: [], state: { ...state, quitAll: { kind: 'idle' } } };
		case 'quit-all-stopped': {
			if (state.quitAll.kind !== 'stopping' || state.ending !== 'none') return unchanged(state);
			if (state.switcher === null) {
				return { commands: [{ kind: 'quit' }], state: { ...state, ending: 'quitting' } };
			}
			// Where the Session switcher is offered, the stop ends only that Session: the window stays,
			// shown or hidden, on the stopped Session, and Desktop goes on for the others.
			return {
				commands: [{ kind: 'stay' }],
				state: { ...state, quitAll: { kind: 'idle' }, stopped: true },
			};
		}
		case 'quit-all-failed':
			if (state.quitAll.kind !== 'stopping' || state.ending !== 'none') return unchanged(state);
			return {
				commands: [{ kind: 'stay' }, { kind: 'report-quit-all-failure', reason: event.reason }],
				state: { ...state, quitAll: { kind: 'failed', reason: event.reason } },
			};
		case 'quit-all-failure-dismissed': {
			if (state.quitAll.kind !== 'failed') return unchanged(state);
			const next: DesktopBackgroundState = { ...state, quitAll: { kind: 'idle' } };
			// The report shows over the window; if the window stayed hidden and no terminal runs, the
			// window has nothing left to reopen for, as when the last terminal ends.
			return state.ending === 'none' && state.window === 'hidden' && nothingToReopen(next)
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
			const summarized = { ...state, summary: event.summary };
			// A Session that runs terminals again, by Start or anything else, is no longer the one
			// a Quit All stopped.
			const next = hasRunningTerminals(summarized) ? { ...summarized, stopped: false } : summarized;
			// The last terminal ended while the window was hidden: nothing remains to reopen. A Quit
			// All that is stopping the Session ends every terminal first and quits only once the stop
			// completes; one that failed leaves Desktop running.
			if (
				state.ending === 'none' &&
				state.window === 'hidden' &&
				nothingToReopen(next) &&
				!quitAllUnderWay(state)
			) {
				return releaseHiddenWindow(next);
			}
			return { commands: [], state: next };
		}
		case 'switcher-changed':
			return {
				commands: [],
				state: {
					...state,
					stopped: state.stopped && event.switcher !== null,
					switcher: event.switcher,
				},
			};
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
			hasRunningTerminals(state),
		stopping,
		windowShown: state.window === 'shown',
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

/**
 * Whether a hidden window has nothing left to reopen for: no terminal runs, and it does not show the
 * Session a Quit All stopped, which stays for the other Sessions where the switcher is offered.
 */
function nothingToReopen(state: DesktopBackgroundState): boolean {
	return !hasRunningTerminals(state) && !state.stopped;
}

/** Whether a confirmed Quit All is stopping the Session or reporting why it could not. */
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
