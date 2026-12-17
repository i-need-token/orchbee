import {
	createTypedActionRuntime,
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionInvocationSource,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { webPageMessages } from '@orchbee/i18n';
import * as React from 'react';

import { readSetting, type UserSettingsControl } from '../../user-settings';
import {
	WORKBENCH_ACTION_IDS,
	workbenchWebPeekMoveInput,
	type WorkbenchActionCatalog,
	type WorkbenchWebPeekMoveInput,
} from '../actions/workbench-action-ids';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import { findWorkbenchAgentDestination } from '../model/project-workbench-agent-overview';
import {
	readWorkbenchClientSelection,
	showWorkbenchClientTarget,
} from '../model/workbench-client-selection';
import type { WorkbenchFloatingAreaModes } from '../model/WorkbenchFloatingAreaModes';
import type { WorkbenchFloatingAreaPlaces } from '../model/WorkbenchFloatingAreaPlaces';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchPanelTerminal } from '../types/workbench-focused-panel';
import type {
	WorkbenchMachineMark,
	WorkbenchMachineMarks,
	WorkbenchOtherMachines,
} from '../types/workbench-other-machines';
import type {
	WorkbenchPanelTerminalWebLinks,
	WorkbenchTerminalFileOpenResult,
	WorkbenchTerminalLinkOtherWay,
	WorkbenchTerminalLinkWay,
} from '../types/workbench-terminal-surface';
import type {
	WorkbenchWebContentDestination,
	WorkbenchWebContentOpener,
	WorkbenchWebContents,
} from '../types/workbench-web-contents';
import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { subscribeToNothing } from '../utils/subscribeToNothing';
import { findWorkbenchWebPage } from './findWorkbenchWebPage';
import { isLocalWebAddress } from './isLocalWebAddress';
import { WebPeek, type WebPeekShown } from './WebPeek';

interface UseWorkbenchWebPeekOptions {
	readonly actionRuntime: ActionRuntime;
	/**
	 * Covers the terminal while the Peek shows, which then takes no keys by itself; the keyboard given
	 * back comes to the Peek the person uses instead.
	 */
	readonly coverTerminal: (takeKeys: () => boolean) => () => void;
	readonly floatingAreaModes: WorkbenchFloatingAreaModes;
	readonly floatingAreaPlaces: WorkbenchFloatingAreaPlaces;
	/** Opens an address in the system browser; absent where the window has none. */
	readonly openExternal: ((url: string) => void) | undefined;
	readonly otherMachines: WorkbenchOtherMachines | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Workbench's scope, where the Peek's commands are registered and run. */
	readonly scope: ActionScope;
	/** The person's settings, where Terminal Links says how a terminal's web links open. */
	readonly userSettings: UserSettingsControl | undefined;
	/** The Session's commands on pages, which move the Peek's page into the layout. */
	readonly webContents: WorkbenchWebContents | undefined;
	/** Desktop's pages, which run the Peek's; null where the window shows none, which has no Peek. */
	readonly webPages: WorkbenchWebPages | null;
}

/** The window's Peek, as the Workbench shows it over the layout. */
export interface WorkbenchWebPeekView {
	/**
	 * Closes the Peek, as its Close button, the close key, `Esc` and a press on the dimmed layout do,
	 * which give the keyboard back to where it was before the person opened or used the Peek.
	 */
	readonly close: (source: ActionInvocationSource) => void;
	/**
	 * Closes the Peek as a press outside it does, which leaves the keyboard where the press puts it.
	 * False where its page asks before it is left: the Peek asks, and the press does nothing else.
	 */
	readonly dismiss: () => boolean;
	/** The machine mark the Peek's address bar shows, as a page's names its machine; absent for none. */
	readonly mark: WorkbenchMachineMark | undefined;
	/** Moves the Peek's page into the shown Workspace, as the Peek's buttons do. */
	readonly move: (input: WorkbenchWebPeekMoveInput) => void;
	/** Whether the Session takes the Peek's page into the layout. */
	readonly movable: boolean;
	/** The window's Peek; null where the window shows no pages. */
	readonly peek: WebPeek | null;
	/** Keeps where the keyboard is, unless the Peek keeps a place already, to give it back on closing. */
	readonly rememberFocus: () => void;
	readonly shown: WebPeekShown | null;
	/** Opens the web addresses terminals show, as Terminal Links says; absent where there is no Peek. */
	readonly terminalWebLinks: WorkbenchPanelTerminalWebLinks | undefined;
}

/** The setting's way, or the system browser's. */
type WebLinkWay = 'peek' | 'system-browser';

const CATEGORY = { id: 'web-page', title: webPageMessages.category };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };
/** The Peek, or the place its page was to go, is gone. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };
const LINK_COMPLETED: WorkbenchTerminalFileOpenResult = { kind: 'completed' };
const LINK_CANCELLED: WorkbenchTerminalFileOpenResult = { kind: 'cancelled' };
const LINK_FAILED: WorkbenchTerminalFileOpenResult = {
	code: 'peek-refused',
	kind: 'failed',
	retryable: true,
};
/** Only the terminal's machine reaches the address, which this computer's browser cannot open. */
const LINK_BLOCKED: WorkbenchTerminalFileOpenResult = {
	code: 'link-policy-blocked',
	kind: 'failed',
	retryable: false,
};
const LOCAL = 'local';
/** Where the Peek's frame is in the window, which keeps the keyboard it gives back once it closes. */
const PEEK_FRAME = '[data-slot="workbench-web-peek"]';

/**
 * The window's Peek, as Arc's: a page over the layout that belongs to no Area. A person's
 * `Ctrl`/`Cmd`+click on a terminal's web address opens it there with the Default profile, on the
 * terminal's machine, as Terminal Links says, which may send it, or every address but a local one, to
 * the system browser instead; a remote terminal's local address only its machine reaches, so it opens
 * in the Peek whatever the setting. An Agent's Peek the Server delivers to this window opens over
 * whatever the window shows, and leaves the keyboard where it is. Its page moves into the shown
 * Workspace without loading again: beside the Panel of the terminal that opened it, by the rule an
 * Agent's page beside follows, into a new Tab after that terminal's, or into a floating window where
 * the Peek stands, shrunk or not.
 */
export function useWorkbenchWebPeek({
	actionRuntime,
	coverTerminal,
	floatingAreaModes,
	floatingAreaPlaces,
	openExternal,
	otherMachines,
	projectWorkspaceRuntime: runtime,
	reportActionOutcome,
	scope,
	userSettings,
	webContents,
	webPages,
}: UseWorkbenchWebPeekOptions): WorkbenchWebPeekView {
	const peek = React.useMemo(() => (webPages === null ? null : new WebPeek(webPages)), [webPages]);
	const readShown = (): WebPeekShown | null => peek?.getSnapshot() ?? null;
	const shown = React.useSyncExternalStore(
		peek?.subscribe ?? subscribeToNothing,
		readShown,
		readShown,
	);
	const readMachineMarks = (): WorkbenchMachineMarks | null =>
		otherMachines?.getSnapshot().marks ?? null;
	const machineMarks = React.useSyncExternalStore(
		otherMachines?.subscribe ?? subscribeToNothing,
		readMachineMarks,
		readMachineMarks,
	);
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<WorkbenchActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	/** Where the keyboard was before the person opened or used the Peek, which it goes back to. */
	const focusBefore = React.useRef<HTMLElement | null>(null);
	const rememberFocus = useMemoizedFn(() => {
		if (focusBefore.current?.isConnected === true) return;
		const active = document.activeElement;
		if (
			active instanceof HTMLElement &&
			active !== document.body &&
			active.closest(PEEK_FRAME) === null
		) {
			focusBefore.current = active;
		}
	});
	const returnFocus = useMemoizedFn(() => {
		const element = focusBefore.current;
		focusBefore.current = null;
		webPages?.focusWindow();
		if (element?.isConnected === true) element.focus({ preventScroll: true });
	});

	const shownWorkspace = useMemoizedFn((): string | null => {
		const location = runtime.getSnapshot().activeLocation;
		return location.kind === 'workspace' ? location.workspaceId : null;
	});
	/** A machine's name, as its mark writes it; one no longer saved goes by the start of its identity. */
	const machineName = (machine: string): string =>
		machineMarks?.machines[machine]?.name ?? machine.slice(0, 8);
	/** Where a terminal runs: `local`, or a machine's identity. */
	const terminalMachine = useMemoizedFn(
		(presentationId: string): string =>
			otherMachines?.getSnapshot().placement?.levels.terminals[presentationId] ?? LOCAL,
	);
	/**
	 * How a person's click opens an address from a terminal on `machine`: the setting's way, except
	 * that a remote terminal's local address, which only its machine reaches, always opens in the Peek.
	 */
	const linkWays = useMemoizedFn((machine: string, url: string) => {
		const local = isLocalWebAddress(url);
		const onlyThere = machine !== LOCAL && local;
		const setting =
			userSettings === undefined
				? 'orchbee'
				: readSetting(userSettings.getSnapshot().snapshot, 'terminal.open_links');
		const main: WebLinkWay =
			onlyThere ||
			openExternal === undefined ||
			setting === 'orchbee' ||
			(setting === 'local-in-orchbee' && local)
				? 'peek'
				: 'system-browser';
		return { main, onlyThere };
	});
	const otherWay = useMemoizedFn(
		(terminal: WorkbenchPanelTerminal, url: string): WorkbenchTerminalLinkOtherWay => {
			const machine = terminalMachine(terminal.presentationId);
			const { main, onlyThere } = linkWays(machine, url);
			if (main === 'system-browser') return { kind: 'orchbee', onlyOn: null };
			return { kind: 'system-browser', onlyOn: onlyThere ? machineName(machine) : null };
		},
	);
	const openLink = useMemoizedFn(
		async (
			terminal: WorkbenchPanelTerminal,
			url: string,
			way: WorkbenchTerminalLinkWay,
		): Promise<WorkbenchTerminalFileOpenResult> => {
			if (peek === null) return LINK_FAILED;
			const machine = terminalMachine(terminal.presentationId);
			const { main, onlyThere } = linkWays(machine, url);
			const other: WebLinkWay = main === 'peek' ? 'system-browser' : 'peek';
			if ((way === 'main' ? main : other) === 'system-browser') {
				if (onlyThere || openExternal === undefined) return LINK_BLOCKED;
				openExternal(url);
				return LINK_COMPLETED;
			}
			rememberFocus();
			const opening = await peek.open(
				{
					machine,
					opener: { kind: 'terminal', presentationId: terminal.presentationId },
					profile: { kind: 'default' },
					url,
				},
				'person',
			);
			switch (opening.kind) {
				case 'opened':
					return LINK_COMPLETED;
				// The person stayed on the page the Peek showed, or opened another meanwhile.
				case 'withdrawn':
					return LINK_CANCELLED;
				case 'busy':
				case 'refused':
					return LINK_FAILED;
			}
		},
	);
	const terminalWebLinks = React.useMemo<WorkbenchPanelTerminalWebLinks | undefined>(
		() =>
			peek === null
				? undefined
				: { open: (terminal, url, way) => openLink(terminal, url, way), otherWay },
		[openLink, otherWay, peek],
	);

	React.useEffect(() => {
		if (peek === null) return undefined;
		const stopFollowing = peek.follow();
		// An Agent's Peek, which the Server delivers to this window.
		const unbind = runtime.bindPeek((request) => peek.open(request, 'agent'));
		/** The Tab boundary right after a Tab of an Area, as its row orders them. */
		const after = (terminalContextId: string, tabId: string): number | undefined => {
			const tabs = runtime
				.getTerminalContext(terminalContextId)
				?.panelWorkspaceStore.getSnapshot().tabs;
			const index = tabs?.findIndex((tab) => tab.tabId === tabId) ?? -1;
			return index < 0 ? undefined : index + 1;
		};
		/**
		 * The Panel the Peek's page goes beside, or after whose Tab: that of what opened it, while the
		 * shown Workspace holds it, else the one the window's keys act on.
		 */
		const origin = (
			opener: WorkbenchWebContentOpener | undefined,
			workspaceId: string,
		): Extract<WorkbenchWebContentDestination, { readonly kind: 'beside' }> | null => {
			let place:
				| (Omit<Extract<WorkbenchWebContentDestination, { readonly kind: 'beside' }>, 'kind'> & {
						readonly workspaceId: string;
				  })
				| null = null;
			if (opener?.kind === 'terminal') {
				place = findWorkbenchAgentDestination(runtime, opener.presentationId);
			} else if (opener?.kind === 'page') {
				place = findWorkbenchWebPage(runtime, opener.contentId);
			}
			if (place !== null && place.workspaceId === workspaceId) {
				const { panelId, tabId, terminalContextId } = place;
				return { kind: 'beside', panelId, tabId, terminalContextId };
			}
			const selection = readWorkbenchClientSelection(runtime);
			if (selection === null || selection === undefined) return null;
			const { panelId, tabId, terminalContextId } = selection;
			return panelId === null || tabId === null
				? null
				: { kind: 'beside', panelId, tabId, terminalContextId };
		};
		/** The Panel of the terminal a move names, while the shown Workspace holds it. */
		const named = (
			presentationId: string,
			workspaceId: string,
		): Extract<WorkbenchWebContentDestination, { readonly kind: 'beside' }> | null => {
			const place = findWorkbenchAgentDestination(runtime, presentationId);
			if (place === null || place.workspaceId !== workspaceId) return null;
			const { panelId, tabId, terminalContextId } = place;
			return { kind: 'beside', panelId, tabId, terminalContextId };
		};
		const destination = (
			input: WorkbenchWebPeekMoveInput,
			opener: WorkbenchWebContentOpener | undefined,
			workspaceId: string,
		): WorkbenchWebContentDestination | null => {
			if (input.to !== 'beside' && input.to !== 'new-tab') return { kind: 'float' };
			const beside =
				input.terminal === undefined
					? origin(opener, workspaceId)
					: named(input.terminal, workspaceId);
			if (beside === null || input.to === 'beside') return beside;
			const index = after(beside.terminalContextId, beside.tabId);
			return {
				kind: 'new-tab',
				terminalContextId: beside.terminalContextId,
				...(index === undefined ? {} : { index }),
			};
		};
		/** Whether the window shows the Peek, which it no longer does once its page moved. */
		const shows = (): boolean => {
			const current = peek.getSnapshot();
			return current !== null && current.phase !== 'moved';
		};
		const showsPage = (): boolean => {
			const current = peek.getSnapshot();
			return current?.phase === 'shown' && current.contentId !== null;
		};
		const registrations = [
			typedRuntime.register(
				scope,
				defineAction({
					category: CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => WORKBENCH_ACTION_IDS.closeWebPeek,
						mode: 'foreground',
					},
					// The close key stays the Peek's while it shows, also while it closes, asks or moves, so
					// that a second press closes nothing beneath it.
					getAvailability: () => (shows() ? ENABLED : HIDDEN),
					// The Peek's own buttons and the close key close it; Search does not list it.
					getDiscoveryAvailability: () => HIDDEN,
					handler: {
						execute: (context) => {
							const current = peek.getSnapshot();
							if (current === null || current.phase === 'moved') return SCOPE_CHANGED;
							if (current.phase !== 'shown') return UNCHANGED;
							context.markCommitted();
							peek.close();
							return COMPLETED;
						},
					},
					id: WORKBENCH_ACTION_IDS.closeWebPeek,
					input: noActionInput,
					title: webPageMessages.peekClose,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: CATEGORY,
					execution: {
						concurrency: 'reject-duplicate',
						concurrencyKey: () => WORKBENCH_ACTION_IDS.moveWebPeek,
						mode: 'foreground',
					},
					getAvailability: () =>
						webContents !== undefined && shownWorkspace() !== null && showsPage()
							? ENABLED
							: HIDDEN,
					handler: {
						execute: async (context, input) => {
							const workspaceId = shownWorkspace();
							if (webContents === undefined || workspaceId === null) return SCOPE_CHANGED;
							const moving = peek.beginMove();
							if (moving === null) return SCOPE_CHANGED;
							const { machine, opener, profile, url } = moving.request;
							const to = destination(input, opener, workspaceId);
							if (to === null) {
								peek.stayedUnmoved(moving.peekId);
								return SCOPE_CHANGED;
							}
							// A floating window this window asks for shows as a window, not shrunk.
							const release = input.to === 'float' ? floatingAreaModes.expect() : null;
							let moved: Awaited<ReturnType<WorkbenchWebContents['open']>>;
							try {
								moved = await webContents.open(context, {
									adopt: moving.contentId,
									destination: to,
									machine,
									profile,
									url: webPages?.getSnapshot().pages.get(moving.contentId)?.url ?? url,
									workspaceId,
									...(opener === undefined ? {} : { opener }),
								});
							} finally {
								release?.();
							}
							if (moved.kind !== 'completed' || moved.value === undefined) {
								peek.stayedUnmoved(moving.peekId);
								return moved.kind === 'completed' || moved.kind === 'unchanged' ? UNCHANGED : moved;
							}
							const { panelId, tabId, terminalContextId } = moved.value;
							if (input.to === 'float' || input.to === 'pip') {
								// The window stands where the Peek stood, above the others.
								floatingAreaPlaces.keep([
									...floatingAreaPlaces.getSnapshot().filter(({ id }) => id !== terminalContextId),
									{ ...input.place, id: terminalContextId },
								]);
								floatingAreaModes.set(terminalContextId, input.to === 'pip' ? 'pip' : 'window');
							}
							peek.moved(moving.peekId);
							if (input.to === 'pip') {
								returnFocus();
							} else if (shownWorkspace() === workspaceId) {
								focusBefore.current = null;
								showWorkbenchClientTarget(runtime, {
									contentId: moving.contentId,
									kind: 'panel',
									panelId,
									tabId,
									terminalContextId,
								});
								if (input.to === 'float') runtime.showArea(terminalContextId);
								runtime.focusArea(terminalContextId);
							}
							return COMPLETED;
						},
					},
					id: WORKBENCH_ACTION_IDS.moveWebPeek,
					input: workbenchWebPeekMoveInput,
					title: webPageMessages.peekMove,
				}),
			),
		];
		// Asks the person whether to leave the Peek's page, which asks before it is left, as a close of a
		// page asks; staying keeps it. The question goes once the page no longer waits for the answer.
		let asking: { readonly controller: AbortController; readonly peekId: number } | null = null;
		const stopAsking = peek.subscribe(() => {
			const current = peek.getSnapshot();
			const waiting = current?.phase === 'asking' ? current : null;
			if (asking !== null && asking.peekId !== waiting?.peekId) {
				asking.controller.abort();
				asking = null;
			}
			if (waiting === null || asking !== null) return;
			const { contentId, peekId } = waiting;
			// A page not shown yet had no press, without which Chrome asks nothing before it is left either.
			if (contentId === null) {
				peek.leave(peekId);
				return;
			}
			const controller = new AbortController();
			asking = { controller, peekId };
			void runtime.askToLeavePages([contentId], controller.signal).then(
				(leaves) => {
					if (asking?.peekId === peekId) asking = null;
					if (leaves === true) peek.leave(peekId);
					else peek.stay(peekId);
				},
				() => peek.stay(peekId),
			);
		});
		// Once the Peek ends, the keyboard goes back to where it was, unless it went somewhere else since.
		const stopReturning = peek.subscribe(() => {
			if (peek.getSnapshot() !== null || focusBefore.current === null) return;
			const active = document.activeElement;
			if (active === null || active === document.body || active.closest(PEEK_FRAME) !== null) {
				returnFocus();
			} else {
				focusBefore.current = null;
			}
		});
		return () => {
			stopReturning();
			stopAsking();
			asking?.controller.abort();
			for (const registration of registrations) registration.dispose();
			unbind();
			stopFollowing();
		};
	}, [
		floatingAreaModes,
		floatingAreaPlaces,
		peek,
		returnFocus,
		runtime,
		scope,
		shownWorkspace,
		typedRuntime,
		webContents,
		webPages,
	]);

	// The Peek lies over the terminal, which takes no keys by itself meanwhile.
	const showing = shown !== null && shown.phase !== 'moved';
	React.useEffect(() => {
		if (!showing || peek === null || webPages === null) return undefined;
		return coverTerminal(() => {
			const current = peek.getSnapshot();
			if (current?.phase !== 'shown' || current.contentId === null || !peek.inUse()) return false;
			webPages.focus(current.contentId);
			return true;
		});
	}, [coverTerminal, peek, showing, webPages]);
	const close = useMemoizedFn((source: ActionInvocationSource) => {
		reportActionOutcome(source, () =>
			typedRuntime.execute(WORKBENCH_ACTION_IDS.closeWebPeek, undefined, { scope, source }),
		);
	});
	const dismiss = useMemoizedFn((): boolean => {
		const current = peek?.getSnapshot() ?? null;
		if (current === null || current.phase === 'moving') return true;
		const { contentId } = current;
		const page = contentId === null ? undefined : webPages?.getSnapshot().pages.get(contentId);
		if (page?.confirmsLeaving === true) {
			// One that asks already asks no more.
			close('pointer');
			return false;
		}
		if (current.phase === 'shown') {
			focusBefore.current = null;
			peek?.close();
		}
		return true;
	});
	const move = useMemoizedFn((input: WorkbenchWebPeekMoveInput) => {
		reportActionOutcome(
			'pointer',
			() =>
				typedRuntime.execute(WORKBENCH_ACTION_IDS.moveWebPeek, input, { scope, source: 'pointer' }),
			webPageMessages.peekMoveFailed,
		);
	});
	// The Peek names its machine as a page names its own: unless both it and the Workspace shown are
	// this computer's.
	let mark: WorkbenchMachineMark | undefined;
	if (shown !== null) {
		const workspaceId = shownWorkspace();
		const workspaceMachine =
			workspaceId === null
				? LOCAL
				: (otherMachines?.getSnapshot().placement?.levels.workspaces[workspaceId] ?? LOCAL);
		const { machine } = shown.request;
		if (machine !== LOCAL || workspaceMachine !== LOCAL) {
			mark = machineMarks?.machines[machine] ?? { color: null, name: machineName(machine) };
		}
	}
	return {
		close,
		dismiss,
		mark,
		movable: webContents !== undefined,
		move,
		peek,
		rememberFocus,
		shown,
		terminalWebLinks,
	};
}
