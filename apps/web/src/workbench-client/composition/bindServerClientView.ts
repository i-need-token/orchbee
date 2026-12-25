import { WorkbenchContentIdSchema } from '@orchbee/workbench-client-protocol';

import {
	readWorkbenchClientSelection,
	readWorkbenchShownContentId,
	readWorkbenchShownFileContents,
	readWorkbenchShownPresentationId,
	readWorkbenchShownTabIds,
	resolveActiveTerminalPresentationId,
	showWorkbenchClientTarget,
	type WorkbenchClientTarget,
	type WorkbenchProjectWorkspaceRuntime,
} from '../../workbench';

import type { ServerConnection } from '../server-connection';
import {
	ServerClientView,
	serverSplitRatioAt,
	setServerSplitRatio,
	type ServerClientViewBinding,
	type ServerClientViewControl,
	type ServerClientViewOutcome,
	type ServerClientViewSample,
	type ServerWorkbenchSession,
} from '../server-workbench';
import { readServerWorkspaceView } from './readServerWorkspaceView';

/** How long a control waits for the publication it names before the window gives up on it. */
const PUBLICATION_WAIT_MILLISECONDS = 5_000;
/** How long the window waits before it publishes again after a view stopped, doubled by each failure. */
const RENEWAL_WAIT_MILLISECONDS = 1_000;
const RENEWAL_WAIT_MAXIMUM_MILLISECONDS = 30_000;
/** The most file contents a view names unsaved; any past them go unreported. */
const WORKBENCH_MAXIMUM_UNSAVED_CONTENTS = 256;
/** The most Areas of Tabs whose shown Tab a view names; any past them go unreported. */
const WORKBENCH_MAXIMUM_SHOWN_TABS = 16;

type Reason = Extract<ServerClientViewOutcome, { readonly kind: 'rejected' }>['reason'];
type RatioIntent = Extract<ServerClientViewControl['intent'], { readonly kind: 'set-split-ratio' }>;
type PeekIntent = Extract<ServerClientViewControl['intent'], { readonly kind: 'peek' }>;

/**
 * Why the Peek did not show the page: the person uses the Peek; Desktop could not open the page; or
 * the request was withdrawn, as by a later one.
 */
const PEEK_REFUSALS = {
	busy: 'peek-busy',
	refused: 'target-unavailable',
	withdrawn: 'interrupted',
} as const satisfies Readonly<Record<'busy' | 'refused' | 'withdrawn', Reason>>;

interface Answer {
	readonly outcome: ServerClientViewOutcome;
	/** The view the outcome was observed in; null sends the window's view when the answer leaves. */
	readonly view: ServerClientViewSample | null;
}

/** The view this window publishes, which a configured command names as its source. */
export interface BoundServerClientView {
	/** Binds a view the window showed to the Server's record of it, as the TUI binds a command. */
	bind(sample: ServerClientViewSample): Promise<ServerClientViewBinding>;
	/** The Server's name for this window's record, once it named one; null where it named none. */
	clientId(): Promise<string | null>;
	dispose(): void;
	/** What the window shows now, or null while that is not settled enough to report. */
	sample(): ServerClientViewSample | null;
}

/**
 * Reports what this window shows to the Server and shows what the CLI asks of it, so that a Workspace,
 * Tab, Panel or terminal focus, a zoom and a split's ratio reach the window as they reach the TUI. The
 * window reports itself ready throughout and answers a control once the change is drawn: after React
 * commits what the runtime now holds. A view that stopped, as one whose answer did not come in time on a
 * busy computer, is followed by another under a new record, so that one lost answer does not cut the
 * window off from links, Agents' pages and the CLI. Returns null when the connection holds no lane for
 * the first view.
 */
export function bindServerClientView({
	areaCommands = false,
	clientKind = false,
	connection,
	runtime,
	session,
}: {
	/**
	 * Whether the Session serves the Area commands. The window then reports the file contents it holds
	 * unsaved, which the Session keeps from any removal, and the Tab each of its Areas of Tabs shows,
	 * by which the CLI finds the window of a terminal in any of them.
	 */
	readonly areaCommands?: boolean | undefined;
	/** Whether the Session takes the kind of Client a view comes from, as it lists `client-kind`. */
	readonly clientKind?: boolean | undefined;
	readonly connection: Pick<ServerConnection, 'closeLane' | 'exchange' | 'openLane' | 'subscribe'>;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	readonly session: Pick<ServerWorkbenchSession, 'published' | 'snapshot' | 'submit' | 'subscribe'>;
}): BoundServerClientView | null {
	let disposed = false;
	const timers = new Set<ReturnType<typeof setTimeout>>();
	const wait = (milliseconds: number): Promise<void> =>
		new Promise((resolve) => {
			const timer = setTimeout(() => {
				timers.delete(timer);
				resolve();
			}, milliseconds);
			timers.add(timer);
		});
	const sample = (): ServerClientViewSample | null => {
		const selection = readWorkbenchClientSelection(runtime);
		if (selection === undefined) return null;
		const held = areaCommands ? runtime.getUnsavedContents() : [];
		const shown =
			areaCommands && selection !== null ? readWorkbenchShownTabIds(runtime, selection) : [];
		return {
			phase: 'ready',
			selection,
			workbenchRevision: session.snapshot.revision,
			...(shown.length === 0 ? {} : { shownTabIds: shown.slice(0, WORKBENCH_MAXIMUM_SHOWN_TABS) }),
			...(held.length === 0
				? {}
				: { unsavedContents: held.slice(0, WORKBENCH_MAXIMUM_UNSAVED_CONTENTS) }),
		};
	};
	/** Waits for the publication a control names; false when it did not come in time. */
	const reached = async (minimumWorkbenchRevision: string): Promise<boolean> => {
		const minimum = BigInt(minimumWorkbenchRevision);
		if (BigInt(session.snapshot.revision) >= minimum) return true;
		await Promise.race([
			session.published(minimumWorkbenchRevision),
			wait(PUBLICATION_WAIT_MILLISECONDS),
		]);
		return BigInt(session.snapshot.revision) >= minimum;
	};
	/**
	 * Sets a split's ratio in the Session, as the TUI does, and answers once the window drew the
	 * publication that carries it, whether or not the window shows that Tab.
	 */
	const adjust = async (intent: RatioIntent, minimumWorkbenchRevision: string): Promise<Answer> => {
		if (!(await reached(minimumWorkbenchRevision))) {
			return {
				outcome: { kind: 'rejected', reason: disposed ? 'interrupted' : 'projection-unavailable' },
				view: null,
			};
		}
		const result = await setServerSplitRatio(
			session,
			intent,
			performance.now() + PUBLICATION_WAIT_MILLISECONDS,
		);
		if (result.kind === 'refused') {
			return { outcome: { kind: 'rejected', reason: result.reason }, view: null };
		}
		if (result.kind === 'unknown') {
			return { outcome: { kind: 'incomplete', reason: 'projection-unavailable' }, view: null };
		}
		// React commits a store change within the task that made it, so the next task sees it drawn.
		await wait(0);
		const { revision } = session.snapshot;
		const view = sample();
		if (
			disposed ||
			view === null ||
			serverSplitRatioAt(session.snapshot, intent) !== result.split.ratio
		) {
			// Something else moved the split or the window before the change was drawn.
			return { outcome: { kind: 'incomplete', reason: 'interrupted' }, view: null };
		}
		const { selection } = view;
		return {
			outcome: {
				adjustment: {
					change: { kind: 'split', split: result.split },
					selected:
						selection !== null &&
						selection.terminalContextId === intent.terminalContextId &&
						selection.tabId === intent.tabId,
					tabId: intent.tabId,
					terminalContextId: intent.terminalContextId,
					// The revision the view reports, as the protocol requires of a Tab the window shows.
					workbenchRevision: revision,
				},
				kind: 'layout-adjusted',
			},
			view,
		};
	};
	/**
	 * Shows the page an Agent asked for in this window's Peek, over whatever the window shows, and
	 * answers once Desktop named it; a Peek the person uses stays, and the answer says it is busy.
	 */
	const peek = async ({ machine, opener, profile, url }: PeekIntent): Promise<Answer> => {
		const opening = runtime.openPeek({
			machine,
			profile,
			url,
			...(opener === undefined ? {} : { opener }),
		});
		if (opening === null) {
			return { outcome: { kind: 'rejected', reason: 'projection-unavailable' }, view: null };
		}
		const opened = await opening;
		if (opened.kind === 'opened') {
			// Desktop names the page, which the protocol takes only as a content's identity.
			const contentId = WorkbenchContentIdSchema.safeParse(opened.contentId);
			return contentId.success
				? { outcome: { contentId: contentId.data, kind: 'peek-opened' }, view: null }
				: { outcome: { kind: 'rejected', reason: 'target-unavailable' }, view: null };
		}
		return { outcome: { kind: 'rejected', reason: PEEK_REFUSALS[opened.kind] }, view: null };
	};
	const execute = async ({
		intent,
		minimumWorkbenchRevision,
	}: ServerClientViewControl): Promise<Answer> => {
		if (intent.kind === 'set-split-ratio') return adjust(intent, minimumWorkbenchRevision);
		if (intent.kind === 'peek') return peek(intent);
		if (intent.kind === 'workspace-view') {
			if (!(await reached(minimumWorkbenchRevision))) {
				return {
					outcome: {
						kind: 'rejected',
						reason: disposed ? 'interrupted' : 'projection-unavailable',
					},
					view: null,
				};
			}
			const view = sample();
			const workspace =
				disposed || view === null
					? null
					: readServerWorkspaceView(runtime, intent.workspaceId, view);
			if (workspace === null) {
				const listed = runtime.getSnapshot().workspaces.some(({ id }) => id === intent.workspaceId);
				let reason: Reason = listed ? 'projection-unavailable' : 'target-unavailable';
				if (disposed) reason = 'interrupted';
				return { outcome: { kind: 'rejected', reason }, view: null };
			}
			return { outcome: { kind: 'workspace-view-read', workspace }, view };
		}
		// As in the TUI, an answer claims a partial change once the window moved for the control.
		let effect = false;
		const failed = (reason: Reason): Answer => ({
			outcome: { kind: effect ? 'incomplete' : 'rejected', reason },
			view: null,
		});
		/**
		 * Shows the target in front, with the keys on its Area of Tabs: the floating window out of picture
		 * in picture, or the docked Area out from under that window, which the keys also bring from under
		 * another docked Area maximized. Waits until React has drawn it; the reason it could not
		 * otherwise.
		 */
		const show = async (next: WorkbenchClientTarget): Promise<Reason | null> => {
			const navigation = showWorkbenchClientTarget(runtime, next);
			if (navigation.kind === 'unavailable') return 'target-unavailable';
			if (navigation.changed) effect = true;
			const drawn = runtime.showArea(next.terminalContextId);
			// Only the mounted Workbench draws a floating window.
			if (drawn === null && floating(runtime, next.terminalContextId)) {
				return 'projection-unavailable';
			}
			const refocused =
				runtime.getFocusedTerminalContext()?.terminalContextId !== next.terminalContextId;
			if (refocused) runtime.focusArea(next.terminalContextId);
			if (navigation.changed || refocused || drawn === true) {
				effect = true;
				// React commits a store change within the task that made it, so the next task sees it drawn.
				await wait(0);
			}
			return null;
		};
		let target = navigationTarget(intent);
		if (target === null) return failed('unsupported');
		const focusInput =
			intent.kind === 'context' ||
			intent.kind === 'tab' ||
			intent.kind === 'panel' ||
			intent.kind === 'terminal-focus' ||
			intent.kind === 'content-focus'
				? runtime.claimTerminalInputFocus()
				: undefined;
		const focusFile =
			intent.kind === 'content-focus' ? runtime.claimFileContentInputFocus() : undefined;
		const minimum = BigInt(minimumWorkbenchRevision);
		if (!(await reached(minimumWorkbenchRevision))) {
			return failed(disposed ? 'interrupted' : 'projection-unavailable');
		}
		if (disposed) return failed('interrupted');
		const unshown = await show(target);
		if (unshown !== null) return failed(unshown);
		let outcome: ServerClientViewOutcome = { kind: 'applied' };
		if (target.kind === 'panel' && (intent.kind === 'toggle-zoom' || intent.kind === 'zoom')) {
			const selection = readWorkbenchClientSelection(runtime);
			const previouslyZoomed = selection?.zoomed ?? false;
			if (selection?.panelCount === 1 && (intent.kind === 'toggle-zoom' || intent.enabled)) {
				// As in the TUI, a Tab of one Panel has nothing to zoom.
				outcome = { kind: 'zoom-unchanged' };
			} else if (intent.kind === 'toggle-zoom') {
				// The zoom followed the focus onto the Panel, so the toggle starts from the Tab's own zoom.
				target = { ...target, zoomed: !previouslyZoomed };
				const unzoomed = await show(target);
				if (unzoomed !== null) return failed(unzoomed);
				outcome = { kind: 'zoom-toggled', previouslyZoomed };
			}
		}
		const view = sample();
		if (
			!disposed &&
			view !== null &&
			observed(target, minimum, view, outcome) &&
			(target.kind !== 'panel' ||
				((target.presentationId === undefined ||
					readWorkbenchShownPresentationId(runtime, target) === target.presentationId) &&
					(target.contentId === undefined ||
						readWorkbenchShownContentId(runtime, target) === target.contentId)))
		) {
			const presentationId = resolveActiveTerminalPresentationId(runtime);
			if (presentationId !== null) focusInput?.(presentationId);
			else if (target.kind === 'panel' && target.contentId !== undefined) {
				focusInput?.(target.contentId);
				focusFile?.(target.contentId);
			}
			return { outcome, view };
		}
		// Something else moved the window before the change was drawn.
		return failed('interrupted');
	};

	/** The view published now; null between one that stopped and the next. */
	let clientView: ServerClientView | null = null;
	let renewal: ReturnType<typeof setTimeout> | undefined;
	let renewalWait = RENEWAL_WAIT_MILLISECONDS;
	const publish = (): ServerClientView | null => {
		if (disposed) return null;
		clearTimeout(renewal);
		const opened = ServerClientView.open({
			...(clientKind ? { clientKind: 'desktop' as const } : {}),
			connection,
			onControl: (control) => {
				void execute(control).then(
					({ outcome, view }) => opened?.complete(control.operationId, outcome, view),
					() =>
						opened?.complete(control.operationId, { kind: 'incomplete', reason: 'interrupted' }),
				);
			},
			onStopped: (named) => {
				if (named) renewalWait = RENEWAL_WAIT_MILLISECONDS;
				publishLater();
			},
			sample,
			sessionId: session.snapshot.sessionId,
		});
		if (opened === null) publishLater();
		// The subscription a view opens with may have stopped it already.
		clientView = opened?.stopped === false ? opened : null;
		return clientView;
	};
	const publishLater = (): void => {
		clientView = null;
		clearTimeout(renewal);
		renewal = setTimeout(publish, renewalWait);
		renewalWait = Math.min(2 * renewalWait, RENEWAL_WAIT_MAXIMUM_MILLISECONDS);
	};
	if (publish() === null) {
		clearTimeout(renewal);
		return null;
	}
	const changed = (): void => clientView?.changed();
	const stopView = runtime.subscribeClientView(changed);
	const stopPublication = session.subscribe(changed);
	const stopRelease = areaCommands
		? runtime.bindUnsavedContentsRelease(
				(contentIds) => clientView?.released(contentIds) ?? Promise.resolve(),
			)
		: () => undefined;
	const stopHolds = areaCommands
		? watchHeldElsewhere(runtime, () => clientView?.heldElsewhere() ?? Promise.resolve(null))
		: () => undefined;
	return {
		bind: (shown) =>
			(clientView ?? publish())?.bind(shown) ?? Promise.resolve({ kind: 'unavailable' }),
		clientId: async () => {
			const named = (await clientView?.clientId()) ?? null;
			if (named !== null) return disposed ? null : named;
			// What asks for the record does not wait out the pause before the next view.
			return (await (clientView ?? publish())?.clientId()) ?? null;
		},
		dispose: () => {
			if (disposed) return;
			disposed = true;
			stopView();
			stopPublication();
			stopRelease();
			stopHolds();
			for (const timer of timers) clearTimeout(timer);
			timers.clear();
			clearTimeout(renewal);
			clientView?.dispose();
			clientView = null;
		},
		sample,
	};
}

/**
 * Reads which file contents other Clients hold unsaved whenever this window comes to the front and
 * whenever the file contents its shown Workspace holds change, one reading at a time.
 */
function watchHeldElsewhere(
	runtime: WorkbenchProjectWorkspaceRuntime,
	heldElsewhere: () => Promise<ReadonlySet<string> | null>,
): () => void {
	let stopped = false;
	let reading = false;
	let again = false;
	let shownFiles = '';
	const read = (): void => {
		if (stopped) return;
		if (reading) {
			again = true;
			return;
		}
		reading = true;
		void heldElsewhere().then((held) => {
			reading = false;
			if (stopped) return;
			if (held !== null) runtime.holdElsewhere(held);
			if (again) {
				again = false;
				read();
			}
		});
	};
	const viewChanged = (): void => {
		const files = JSON.stringify(readWorkbenchShownFileContents(runtime));
		if (files === shownFiles) return;
		shownFiles = files;
		read();
	};
	const stopView = runtime.subscribeClientView(viewChanged);
	globalThis.addEventListener('focus', read);
	viewChanged();
	return () => {
		stopped = true;
		stopView();
		globalThis.removeEventListener('focus', read);
		runtime.holdElsewhere(new Set());
	};
}

/**
 * Where a navigation intent asks the window to look; null for what this window does not run yet. A
 * Peek moves nothing of the layout, so it is no navigation.
 */
function navigationTarget(intent: ServerClientViewControl['intent']): WorkbenchClientTarget | null {
	switch (intent.kind) {
		case 'context':
			return { kind: 'context', terminalContextId: intent.terminalContextId };
		case 'tab':
			return { kind: 'tab', tabId: intent.tabId, terminalContextId: intent.terminalContextId };
		case 'panel':
		case 'toggle-zoom':
		case 'zoom':
			return {
				kind: 'panel',
				panelId: intent.panelId,
				tabId: intent.tabId,
				terminalContextId: intent.terminalContextId,
				zoomed: intent.kind === 'zoom' ? intent.enabled : undefined,
			};
		case 'terminal-focus':
			return {
				kind: 'panel',
				panelId: intent.panelId,
				presentationId: intent.presentationId,
				tabId: intent.tabId,
				terminalContextId: intent.terminalContextId,
			};
		case 'content-focus':
			return {
				contentId: intent.contentId,
				kind: 'panel',
				panelId: intent.panelId,
				tabId: intent.tabId,
				terminalContextId: intent.terminalContextId,
			};
		default:
			return null;
	}
}

/** Whether a terminal context is the Area of Tabs of a Workspace's floating window. */
function floating(runtime: WorkbenchProjectWorkspaceRuntime, terminalContextId: string): boolean {
	return runtime
		.getSnapshot()
		.workspaces.some((workspace) => workspace.floatingTerminalContextId === terminalContextId);
}

/** Whether the drawn view shows the target as the outcome claims, which the Server checks too. */
function observed(
	target: WorkbenchClientTarget,
	minimum: bigint,
	{ selection, workbenchRevision }: ServerClientViewSample,
	outcome: ServerClientViewOutcome,
): boolean {
	if (
		selection === null ||
		BigInt(workbenchRevision) < minimum ||
		selection.terminalContextId !== target.terminalContextId ||
		(target.kind !== 'context' && selection.tabId !== target.tabId) ||
		(target.kind === 'panel' && selection.panelId !== target.panelId)
	) {
		return false;
	}
	switch (outcome.kind) {
		case 'zoom-toggled':
			return selection.panelCount > 1 && selection.zoomed !== outcome.previouslyZoomed;
		case 'zoom-unchanged':
			return selection.panelCount === 1 && !selection.zoomed;
		default:
			return (
				target.kind !== 'panel' || target.zoomed === undefined || selection.zoomed === target.zoomed
			);
	}
}
