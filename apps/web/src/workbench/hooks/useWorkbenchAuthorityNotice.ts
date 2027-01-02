import type { ActionExecution, ActionInvocationSource } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	navigationIconMessages,
	useOrchbeeIntl,
	workbenchMessages,
	type IntlShape,
} from '@orchbee/i18n';
import * as React from 'react';

import {
	clientUpdateWaitMessage,
	SESSION_UPDATE_WAIT_MESSAGES,
	WINDOW_UPDATE_WAIT_MESSAGES,
} from '../../client-update-progress';
import {
	isWorkbenchDirectoryRefusalNotice,
	isWorkbenchWorktreeRefusalNotice,
	readWorkbenchCloseSubject,
	workbenchActionOutcomeNotice,
	workbenchCloseProgressNotice,
	workbenchCloseResultNotice,
	workbenchCloseWithdrawnNotice,
	workbenchConfiguredCommandNotice,
	workbenchCreationFailureNotice,
	workbenchFailureNotice,
	workbenchMachineChangeFailureNotice,
	workbenchNamedFailureNotice,
	workbenchPanelsFailureNotice,
	workbenchSplitFailureNotice,
	workbenchAreaChangeFailureNotice,
	workbenchRefusedMachineNotice,
	workbenchSplitRatioFailureNotice,
	workbenchTabCreationFailureNotice,
	workbenchTabDuplicationFailureNotice,
	workbenchTabDuplicationStoppedNotice,
	workbenchTabsFailureNotice,
	workbenchWorktreeOutcomeNotice,
	workbenchWorktreeProgressNotice,
	WORKBENCH_PAGE_LEAVE_UNANSWERED_NOTICE,
	type WorkbenchAuthorityNotice,
} from '../model/workbench-authority-notice';
import {
	createWorkbenchAgentConfirmationNews,
	isWorkbenchAgentConfirmationAllowedNotice,
} from '../model/workbench-agent-confirmation-news';
import { formatWorkbenchConfiguredCommandName } from '../model/workbench-configured-command-name';
import { listClosedPanels } from '../model/listClosedPanels';
import { workbenchWorktreeFailureDescriptor } from '../model/workbench-worktree-failure';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchNavigationIconRefusal } from '../types/workbench-navigation-icons';
import type { WorkbenchHiddenDockedAreas } from '../model/WorkbenchHiddenDockedAreas';
import type { WorkbenchMachineMoveLeft } from '../types/workbench-machine-move';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchAgentNotResumed,
	WorkbenchAgentStartFailure,
	WorkbenchAuthority,
	WorkbenchHeldRestores,
	WorkbenchTabDuplicationStop,
} from '../types/workbench-authority';
import type { WorkbenchAgentCatalogSource } from '../types/workbench-agent-start';
import type {
	WorkbenchUpdateInstallState,
	WorkbenchUpdateWait,
} from '../types/workbench-client-update';
import type { WorkbenchConfiguredCommands } from '../types/workbench-configured-commands';
import type { WorkbenchOtherMachines } from '../types/workbench-other-machines';
import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { useWorkbenchProgress, type WorkbenchProgress } from './useWorkbenchProgress';
import type {
	WorkbenchWorktreeCommand,
	WorkbenchWorktreeFailureCause,
	WorkbenchWorktreeOutcome,
	WorkbenchWorktrees,
} from '../types/workbench-worktrees';
import { formatWorkbenchMachineMoveNames } from '../utils/formatWorkbenchMachineMoveNames';
import { listShownTerminalPresentationIds } from '../utils/listShownTerminalPresentationIds';
import { isWorkbenchTerminalUnderFloatingFrame } from '../utils/workbench-floating-frame-dom';
import type { WorkbenchSessionUpdateOffer } from './useWorkbenchClientUpdate';
import type { WorkbenchSessionSwitcherNotice } from './useWorkbenchSessionSwitcher';
import { formatWorkbenchAgentProvider } from '../utils/workbench-agent-names';
import { closeConfirmingPageLeave } from '../web-pages/closeConfirmingPageLeave';
import { confirmPageLeave, type WorkbenchPageLeave } from '../web-pages/confirmPageLeave';

export interface WorkbenchAuthorityNoticeView {
	readonly authority: WorkbenchAuthority;
	readonly progress: readonly WorkbenchProgress[];
	readonly track: ReturnType<typeof useWorkbenchProgress>['track'];
	/** A machine's saved name; one no longer saved goes by the start of its identity, as its mark does. */
	readonly machineName: (machine: string) => string;
	readonly notice: {
		readonly message: string;
		readonly persistent: boolean;
		/** Set where it says which step an update is at or why it stands still, as Update's signs do. */
		readonly updateStanding?: boolean | undefined;
	} | null;
	/**
	 * Runs an Action invoked from a control, menu, or shortcut, and says its refusal or failure when no
	 * surface did while it ran.
	 */
	readonly reportActionOutcome: <Execution extends ActionExecution<unknown>>(
		source: ActionInvocationSource,
		start: () => Execution,
		named?: WorkbenchAuthorityNotice['descriptor'],
	) => Execution;
	/**
	 * What stayed behind although the person was told that it goes along with its Workspace to
	 * `machine`, by name; it stays until a press. The TUI says the same.
	 */
	readonly reportMachineMove: (machine: string, left: WorkbenchMachineMoveLeft) => void;
	/** An Agent destination failed revalidation, so nothing moved; the TUI says the same. */
	readonly reportAgentNavigationUnavailable: () => void;
	/** "Don't ask again" in a close question was not saved; it stays until a press. */
	readonly reportCloseStopAskingNotSaved: () => void;
	/** What a worktree form was asked to keep was not saved; it stays until a press. */
	readonly reportWorktreeDefaultsNotSaved: () => void;
	readonly reportDuplicationStopped: (stop: WorkbenchTabDuplicationStop) => void;
	/**
	 * A move of the Session onto this window's version runs, or waits for the reason its offer names;
	 * `null` withdraws what such a move said. The TUI says the same.
	 */
	readonly reportSessionUpdate: (offer: WorkbenchSessionUpdateOffer | null) => void;
	/** A change the Session switcher asked for did not finish; it stays until a press. */
	readonly reportSessionSwitcherFailure: (failure: WorkbenchSessionSwitcherNotice) => void;
	/**
	 * The window could not open the newer version it switches to: Update tries again, or, once a
	 * confirmed Host replacement stopped the Session (`sessionStopped`), Reconnect starts it again.
	 */
	readonly reportUpdateFailed: (sessionStopped: boolean) => void;
	/** The Session reached the version meanwhile, so nothing restarts; the TUI says the same. */
	readonly reportUpdateHostReplacementWithdrawn: () => void;
	/**
	 * A clicked install of the downloaded version runs, until it ends: done withdraws what it said,
	 * failed says so until a press. The TUI says the same.
	 */
	readonly reportUpdateInstall: (state: WorkbenchUpdateInstallState) => void;
	/** Update had nothing to carry out when it ran; the TUI says the same. */
	readonly reportUpdateUnavailable: () => void;
	/**
	 * A Worktree removal chosen from an earlier answer that Git's answer now no longer offers, for
	 * `cause`; it stays until a press, as a failed removal does.
	 */
	readonly reportWorktreeRemovalRefused: (cause: WorkbenchWorktreeFailureCause) => void;
	/**
	 * Update could not switch yet, for the reason named, and the Session's Server moves the Session
	 * by itself once that ends when `movesItself`; the TUI says the same.
	 */
	readonly reportUpdateWaiting: (reason: WorkbenchUpdateWait, movesItself: boolean) => void;
	/**
	 * Update first waits for `pending` managed machines to install the version, until it changes;
	 * 0 withdraws what it said. The TUI says the same.
	 */
	readonly reportUpdatingMachines: (pending: number) => void;
	/** A folder field now shows why its folder was refused, so the status line no longer says it. */
	readonly withdrawDirectoryRefusal: () => void;
	/** The New Branch form now shows why Git refused the branch, so the status line no longer says it. */
	readonly withdrawWorktreeRefusal: () => void;
}

/** What the window says for each reason a Session did not keep a chosen icon. */
const NAVIGATION_ICON_REFUSAL_MESSAGES: Readonly<
	Record<WorkbenchNavigationIconRefusal['reason'], WorkbenchAuthorityNotice['descriptor']>
> = {
	failed: navigationIconMessages.refusedFailed,
	'image-too-large': navigationIconMessages.refusedImageTooLarge,
	'images-full': navigationIconMessages.refusedImagesFull,
	unusable: navigationIconMessages.refusedUnusable,
};

/** The same lifetime a TUI status line gives a transient notice. */
const TIMED_NOTICE_MILLISECONDS = 4_000;
/** A close that settles faster than this reads as immediate, so it never says it is closing. */
const CLOSING_NOTICE_DELAY_MILLISECONDS = 200;
/**
 * As in the TUI, one Tab's close stays off the status line for this long after it began, since its
 * Tab leaving the strip already shows it, so only a slow close says Closing.
 */
const SLOW_TAB_CLOSE_MILLISECONDS = 1_000;

/**
 * A configured command says how it ended, naming it, as the TUI's status line does. The name is read
 * before the command runs, since the configuration may take the command away meanwhile.
 */
function reportingConfiguredCommands(
	commands: WorkbenchConfiguredCommands,
	intl: IntlShape,
	setNotice: React.Dispatch<React.SetStateAction<WorkbenchAuthorityNotice | null>>,
): WorkbenchConfiguredCommands {
	return {
		getSnapshot: () => commands.getSnapshot(),
		run: async (commandId) => {
			const name = formatWorkbenchConfiguredCommandName(intl, commands.getSnapshot(), commandId);
			const outcome = await commands.run(commandId);
			setNotice(workbenchConfiguredCommandNotice(name, outcome));
			return outcome;
		},
		subscribe: (listener) => commands.subscribe(listener),
	};
}

/** The status line has room for one notice. Each creation also keeps its own sidebar row. */
function reportingWorktrees(
	worktrees: WorkbenchWorktrees,
	setNotice: React.Dispatch<React.SetStateAction<WorkbenchAuthorityNotice | null>>,
	track: ReturnType<typeof useWorkbenchProgress>['track'],
	/**
	 * Where the Session serves web pages: how a removal a page refused asks to leave the pages of its
	 * Workspace, which the window shows.
	 */
	leaving: {
		readonly leave: WorkbenchPageLeave;
		readonly pages: (workspaceId: string) => readonly string[];
	} | null,
): WorkbenchWorktrees {
	const report = async (command: WorkbenchWorktreeCommand): Promise<WorkbenchWorktreeOutcome> => {
		const progress = workbenchWorktreeProgressNotice(command);
		setNotice(progress);
		try {
			const outcome = await track(command, (onFinding) => worktrees.run(command, onFinding));
			const next = workbenchWorktreeOutcomeNotice(command, outcome);
			if (next !== null) setNotice(next);
			return outcome;
		} finally {
			setNotice((current) => (current === progress ? null : current));
		}
	};
	const refusedForPage = (outcome: WorkbenchWorktreeOutcome): boolean =>
		outcome.kind === 'failed' && outcome.cause === 'page-unsaved';
	return {
		branches: (workspaceId, text, panel) => worktrees.branches(workspaceId, text, panel),
		discover: (workspaceId, panel, directory) => worktrees.discover(workspaceId, panel, directory),
		known: (workspaceId) => worktrees.known(workspaceId),
		leftBy: (workspaceId) => worktrees.leftBy(workspaceId),
		removalFacts: (workspaceId, checkout) => worktrees.removalFacts(workspaceId, checkout),
		repositoriesIn: (directory) => worktrees.repositoriesIn(directory),
		run: async (command) => {
			if (command.kind !== 'remove' || leaving === null) return report(command);
			// As a close does, a removal asks only once a page of its Workspace refused it.
			const outcome = await confirmPageLeave(
				leaving.leave,
				() => leaving.pages(command.workspaceId),
				new AbortController().signal,
				(leaveConfirmed) => report(leaveConfirmed ? { ...command, leaveConfirmed } : command),
				refusedForPage,
			);
			if (outcome === null) return { cause: 'page-unsaved', kind: 'failed', resumable: null };
			if (refusedForPage(outcome)) setNotice(WORKBENCH_PAGE_LEAVE_UNANSWERED_NOTICE);
			return outcome;
		},
	};
}

/**
 * Starting a held restore says why it did not start, as the TUI's status line does, and that the
 * Agent conversation stays behind when it starts in the home folder instead.
 */
function reportingHeldRestores(
	restores: WorkbenchHeldRestores,
	setNotice: React.Dispatch<React.SetStateAction<WorkbenchAuthorityNotice | null>>,
): WorkbenchHeldRestores {
	return {
		restore: async (presentationId, directory) => {
			setNotice(null);
			const outcome = await restores.restore(presentationId, directory);
			let descriptor: WorkbenchAuthorityNotice['descriptor'] | null = null;
			if (outcome.kind === 'directory-unavailable') {
				descriptor = workbenchMessages.heldRestoreDirectoryUnavailable;
			} else if (outcome.kind === 'not-started') {
				descriptor = workbenchMessages.heldRestoreNotStarted;
			} else if (outcome.agentNotResumed) {
				descriptor = workbenchMessages.heldRestoreAgentNotResumed;
			}
			if (descriptor !== null) setNotice({ descriptor, lifetime: 'timed' });
			return outcome;
		},
	};
}

/** A resume the Server gave up after a restart, worded as the TUI's status line words it. */
function agentNotResumedNotice(
	intl: IntlShape,
	{ providerId, reason }: WorkbenchAgentNotResumed,
): WorkbenchAuthorityNotice {
	return {
		descriptor:
			reason === 'terminal-too-old'
				? workbenchMessages.agentResumeTerminalTooOld
				: workbenchMessages.agentResumePromptUnconfirmed,
		lifetime: 'timed',
		values: { agent: formatWorkbenchAgentProvider(intl, providerId) },
	};
}

/**
 * A start the Server found did not happen, worded as the TUI's start notice. Not found names the
 * key that opens Start Agent to choose another Agent; the shell's prompt never confirmed, or a
 * terminal too old to confirm one, reads like a typed start's own refusal.
 */
function agentStartFailureNotice(
	intl: IntlShape,
	{ providerId, reason }: WorkbenchAgentStartFailure,
	catalog: WorkbenchAgentCatalogSource | undefined,
	startAgentShortcutLabel: string | undefined,
): WorkbenchAuthorityNotice {
	const product =
		catalog?.getSnapshot()?.agents.find((agent) => agent.providerId === providerId)?.productName ??
		formatWorkbenchAgentProvider(intl, providerId);
	const values = { product };
	switch (reason) {
		case 'not-found':
			return startAgentShortcutLabel === undefined
				? { descriptor: workbenchMessages.agentStartNotFoundUnbound, lifetime: 'timed', values }
				: {
						descriptor: workbenchMessages.agentStartNotFound,
						lifetime: 'timed',
						values: { key: startAgentShortcutLabel, product },
					};
		case 'exited':
			return { descriptor: workbenchMessages.agentStartExited, lifetime: 'timed', values };
		case 'unsupported-shell':
			return {
				descriptor: workbenchMessages.agentStartUnsupportedShell,
				lifetime: 'timed',
				values,
			};
		case 'prompt-unconfirmed':
			return { descriptor: workbenchMessages.agentStartNotAtPrompt, lifetime: 'timed' };
		case 'terminal-too-old':
			return { descriptor: workbenchMessages.agentStartTerminalTooOld, lifetime: 'timed' };
	}
}

/** Whether `current` already says what `next` says, so `next` would only restart its time. */
function sameWords(
	current: WorkbenchAuthorityNotice | null,
	next: WorkbenchAuthorityNotice,
): boolean {
	if (current?.descriptor !== next.descriptor) return false;
	const values = Object.entries(next.values ?? {});
	return (
		values.length === Object.keys(current.values ?? {}).length &&
		values.every(([key, value]) => current.values?.[key] === value)
	);
}

/**
 * Reports what the authority decided without taking the person from what they are doing: only a
 * refusal or an unknown outcome needs words, because a committed change shows in the Workbench.
 * Closing ends terminals for every Client, so it also says how it is going and how it ended: a
 * Workspace or Project close says Closed once its Workspaces leave at the Server's acceptance, and
 * one Tab's close says Closing only while it runs slow after its Tab left. Dissolving a Project
 * says that its Workspaces remain. A resume the Server gave up after a restart is said once, and
 * the same words already showing keep their time; so is an Agent start a new terminal carried that
 * did not happen. A confirmation Orchbee answered for an Agent in view is said once, and so is
 * answering that stopped. A task refused because its machine is not connected names that machine,
 * as the TUI's notice does. A close or a Worktree removal a web page refused asks whether to leave
 * the page, and goes again once the person leaves it.
 */
export function useWorkbenchAuthorityNotice(
	authority: WorkbenchAuthority,
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
	/** How this window shows each Workspace's floating window, whose terminals show while it is large. */
	floatingWindows: WorkbenchFloatingWindows,
	/** The docked Areas this window keeps out of view, whose terminals the person does not see. */
	hiddenDockedAreas: WorkbenchHiddenDockedAreas,
	/** Start Agent's effective shortcut, which a not-found start names; absent while it has none. */
	startAgentShortcutLabel?: string,
	/** The saved machines, whose names a refusal for a disconnected machine says. */
	otherMachines?: WorkbenchOtherMachines,
	/** The window's web pages, where a press ends a notice as one in the document does. */
	webPages?: Pick<WorkbenchWebPages, 'listen'>,
): WorkbenchAuthorityNoticeView {
	const intl = useOrchbeeIntl();
	/** A machine's saved name; one no longer saved goes by the start of its identity, as its mark does. */
	const machineName = useMemoizedFn(
		(machine: string): string =>
			otherMachines?.getSnapshot().placement?.rows.find((row) => row.machine === machine)?.name ??
			machine.slice(0, 8),
	);
	const [notice, setNoticeState] = React.useState<WorkbenchAuthorityNotice | null>(null);
	const { progress: activities, track } = useWorkbenchProgress(projectWorkspaceRuntime);
	const noticeRef = React.useRef<WorkbenchAuthorityNotice | null>(null);
	/** Counts each notice written, so an Action's outcome can tell whether a surface already said what happened. */
	const noticeWrites = React.useRef(0);
	const setNotice = useMemoizedFn(
		(update: React.SetStateAction<WorkbenchAuthorityNotice | null>) => {
			// Resolved here, against the latest notice, so the write counter sees each notice as it is written.
			const next = typeof update === 'function' ? update(noticeRef.current) : update;
			noticeRef.current = next;
			if (next !== null) noticeWrites.current += 1;
			setNoticeState(next);
		},
	);
	/**
	 * Runs an Action a person invoked from a control, menu, or shortcut. A refusal or failure that no
	 * surface said while the Action ran is said here, so it never reads as nothing happened.
	 */
	const reportActionOutcome = useMemoizedFn(
		<Execution extends ActionExecution<unknown>>(
			source: ActionInvocationSource,
			start: () => Execution,
			named?: WorkbenchAuthorityNotice['descriptor'],
		): Execution => {
			// Automation and programmatic calls are not a person's control, so their caller owns any outcome.
			if (source === 'automation' || source === 'programmatic') return start();
			const writesBefore = noticeWrites.current;
			const execution = start();
			const say = (outcome: WorkbenchAuthorityNotice | null): void => {
				if (outcome !== null && noticeWrites.current === writesBefore) setNotice(outcome);
			};
			void execution.completion.then(
				(result) => say(workbenchActionOutcomeNotice(result, named)),
				() => say({ descriptor: workbenchMessages.actionUnavailable, lifetime: 'until-press' }),
			);
			return execution;
		},
	);
	// Every field is named, the optional ones too, so a new one cannot quietly drop out here.
	const reportingAuthority = React.useMemo<Required<WorkbenchAuthority>>(() => {
		const { changeAreas, webContents } = authority;
		// A close or a removal a page refused asks whether to leave it where the Session serves pages.
		const pageLeave: WorkbenchPageLeave | null =
			webContents === undefined
				? null
				: {
						ask: (contentIds, signal) =>
							projectWorkspaceRuntime.askToLeavePages(contentIds, signal),
						watch: webContents.watchPagesConfirmingLeave,
					};
		/** Each close as it goes to the authority, with its own progress and its own notice. */
		const reportClose: WorkbenchAuthority['close'] = async (context, closure) => {
			const subject = readWorkbenchCloseSubject(closure, projectWorkspaceRuntime);
			// One Tab's close says Closing only once its Tab has left the strip and it still runs a
			// second after it began, as the TUI's does, and its end says nothing.
			const tab = subject.kind === 'tab';
			let progress: WorkbenchAuthorityNotice | null = null;
			let closingShown = false;
			let left = false;
			let settled = false;
			const showProgress = (): void => {
				if (!closingShown || settled || (tab && !left)) return;
				progress = workbenchCloseProgressNotice(subject);
				setNotice(progress);
			};
			setNotice(null);
			const closingDelay = setTimeout(
				() => {
					closingShown = true;
					showProgress();
				},
				tab ? SLOW_TAB_CLOSE_MILLISECONDS : CLOSING_NOTICE_DELAY_MILLISECONDS,
			);
			const stopWatching = projectWorkspaceRuntime.subscribe(showProgress);
			// As in the TUI, a close whose Workspaces have left reads as done while it settles: what it
			// said leaves with the landing, and only a later failure or lost outcome says more.
			const settle = (): void => {
				settled = true;
				clearTimeout(closingDelay);
				const shown = progress;
				setNotice((current) => (current === shown ? null : current));
			};
			const markLeft = (): void => {
				if (!left) {
					left = true;
					if (tab) showProgress();
					else settle();
				}
				context.markLeft?.();
			};
			try {
				const result = await track(closure, () =>
					authority.close(
						{
							leaveConfirmed: context.leaveConfirmed,
							markCommitted: () => context.markCommitted(),
							markLeft,
							signal: context.signal,
						},
						closure,
					),
				);
				if (settled && result.kind === 'completed') return result;
				const next = workbenchCloseResultNotice(subject, result);
				const shown = progress;
				setNotice((current) => {
					// Saying nothing removes only what this close said, not what later work says.
					if (next === null) return current === shown ? null : current;
					return current?.lifetime === 'until-press' && next.lifetime === 'timed' ? current : next;
				});
				return result;
			} finally {
				clearTimeout(closingDelay);
				stopWatching();
			}
		};
		return {
			minimumSplitPercent: authority.minimumSplitPercent,
			areaCommands: authority.areaCommands,
			childTerminalActions: authority.childTerminalActions,
			machinePlacement: authority.machinePlacement,
			busyTerminals: authority.busyTerminals,
			webContents: authority.webContents,
			processes: authority.processes,
			navigationIcons: authority.navigationIcons,
			usage: authority.usage,
			acknowledgeAgentCompletion: authority.acknowledgeAgentCompletion,
			// Its Action says when the Session took no start, and the start's own notice says the rest.
			startAgentInTerminal: authority.startAgentInTerminal,
			// What comes of each intent shows in the conversation that asked, so it needs no notice here.
			actOnAgentInterface: authority.actOnAgentInterface,
			agentCatalog: authority.agentCatalog,
			machineAgentCatalogs: authority.machineAgentCatalogs,
			agentConfirmations: authority.agentConfirmations,
			agentConversations: authority.agentConversations,
			// How a draft's start went shows on its own page, so it needs no notice here.
			agentDrafts: authority.agentDrafts,
			agentInterfaceIntents: authority.agentInterfaceIntents,
			agentInterfaces: authority.agentInterfaces,
			agentLookups: authority.agentLookups,
			// How each file went shows in the input box it was added to, so it needs no notice here.
			storeTerminalFile: authority.storeTerminalFile,
			// This hook shows their notices itself, so no one below subscribes to them again.
			agentResumeNotices: undefined,
			agentStartNotices: undefined,
			change: async (context, change) => {
				setNotice(null);
				const result = await track(change, () => authority.change(context, change));
				if (change.type === 'tab-renamed') {
					setNotice(workbenchNamedFailureNotice(result, workbenchMessages.tabsRenameNotApplied));
				} else if (change.type === 'tabs-changed' && change.change.kind === 'tab-moved') {
					setNotice(workbenchNamedFailureNotice(result, workbenchMessages.tabsMoveNotApplied));
				} else if (change.type === 'tabs-changed') {
					setNotice(workbenchTabsFailureNotice(result));
				} else if (change.type === 'panel-moved') {
					setNotice(workbenchSplitFailureNotice(result, workbenchMessages.panelsMoveNotApplied));
				} else if (change.type === 'panels-swapped' || change.type === 'panel-renamed') {
					setNotice(workbenchPanelsFailureNotice(result));
				} else if (
					change.type === 'panel-size-adjusted' ||
					change.type === 'panels-equalized' ||
					change.type === 'split-ratio-set'
				) {
					setNotice(workbenchSplitRatioFailureNotice(result));
				} else if (change.type === 'project-renamed') {
					setNotice(workbenchNamedFailureNotice(result, workbenchMessages.projectRenameNotApplied));
				} else if (change.type === 'workspace-updated') {
					setNotice(
						workbenchNamedFailureNotice(result, workbenchMessages.workspaceRenameNotApplied),
					);
				} else if (change.type === 'machine-set') {
					setNotice(
						workbenchRefusedMachineNotice(
							workbenchMachineChangeFailureNotice(result, change.level.kind === 'workspace'),
							result,
							machineName,
						),
					);
				} else {
					setNotice(workbenchFailureNotice(result));
				}
				return result;
			},
			close:
				pageLeave === null
					? reportClose
					: async (context, closure) => {
							const result = await closeConfirmingPageLeave(
								pageLeave,
								projectWorkspaceRuntime,
								context,
								closure,
								reportClose,
							);
							// A page refused it while nobody could be asked about it.
							if (result.kind === 'blocked' && result.code === 'page-unsaved') {
								setNotice(WORKBENCH_PAGE_LEAVE_UNANSWERED_NOTICE);
							}
							return result;
						},
			create: async (context, creation) => {
				setNotice(null);
				const result = await track(creation, () => authority.create(context, creation));
				setNotice(
					workbenchRefusedMachineNotice(
						workbenchCreationFailureNotice(creation, result),
						result,
						machineName,
					),
				);
				return result;
			},
			createProject: async (context, name) => {
				setNotice(null);
				const result = await authority.createProject(context, name);
				setNotice(workbenchNamedFailureNotice(result, workbenchMessages.projectCreateNotApplied));
				return result;
			},
			createChildTerminal: async (context, creation) => {
				setNotice(null);
				const result = await track(
					{ type: 'terminal-start', terminalContextId: creation.terminalContextId },
					() => authority.createChildTerminal(context, creation),
				);
				setNotice(
					workbenchRefusedMachineNotice(
						workbenchNamedFailureNotice(result, workbenchMessages.childTerminalNotCreated),
						result,
						machineName,
					),
				);
				return result;
			},
			createPanelTerminal: async (context, creation) => {
				setNotice(null);
				const result = await track(
					{ type: 'terminal-start', terminalContextId: creation.terminalContextId },
					() => authority.createPanelTerminal(context, creation),
				);
				setNotice(
					workbenchRefusedMachineNotice(
						workbenchSplitFailureNotice(result, workbenchMessages.panelsSplitNotApplied),
						result,
						machineName,
					),
				);
				return result;
			},
			createTab: async (context, creation) => {
				setNotice(null);
				const result = await track(
					{ type: 'terminal-start', terminalContextId: creation.terminalContextId },
					() => authority.createTab(context, creation),
				);
				setNotice(
					workbenchRefusedMachineNotice(
						workbenchTabCreationFailureNotice(result),
						result,
						machineName,
					),
				);
				return result;
			},
			duplicateTabs: async (context, duplication) => {
				setNotice(null);
				const result = await track(
					{ type: 'terminal-start', terminalContextId: duplication.terminalContextId },
					() => authority.duplicateTabs(context, duplication),
				);
				setNotice(workbenchTabDuplicationFailureNotice(result));
				return result;
			},
			heldRestores:
				authority.heldRestores === undefined
					? undefined
					: reportingHeldRestores(authority.heldRestores, setNotice),
			launchProfiles: authority.launchProfiles,
			changeAreas:
				changeAreas === undefined
					? undefined
					: async (context, change) => {
							setNotice(null);
							const result = await changeAreas(context, change);
							setNotice(workbenchAreaChangeFailureNotice(result, change));
							return result;
						},
			// The File Bar reports what a file open or a rename leaves undone itself.
			openFileContent: authority.openFileContent,
			otherMachinePlace: authority.otherMachinePlace,
			terminalDirectory: authority.terminalDirectory,
			terminalPresentation: authority.terminalPresentation,
			terminalStopped: authority.terminalStopped,
			updateFileContent: authority.updateFileContent,
			watchClose: (closure, onChanged) =>
				authority.watchClose(closure, () => {
					setNotice(workbenchCloseWithdrawnNotice(closure));
					onChanged();
				}),
			worktrees:
				authority.worktrees === undefined
					? undefined
					: reportingWorktrees(
							authority.worktrees,
							setNotice,
							track,
							pageLeave === null
								? null
								: {
										leave: pageLeave,
										pages: (workspaceId) =>
											listClosedPanels(projectWorkspaceRuntime, {
												type: 'workspace-close',
												workspaceId,
											}).flatMap(({ content }) =>
												content.kind === 'web' ? [content.contentId] : [],
											),
									},
						),
			configuredCommands:
				authority.configuredCommands === undefined
					? undefined
					: reportingConfiguredCommands(authority.configuredCommands, intl, setNotice),
		};
	}, [authority, track, intl, machineName, projectWorkspaceRuntime, setNotice]);
	const reportDuplicationStopped = useMemoizedFn((stop: WorkbenchTabDuplicationStop) => {
		setNotice(workbenchTabDuplicationStoppedNotice(stop));
	});
	const reportMachineMove = useMemoizedFn((machine: string, left: WorkbenchMachineMoveLeft) => {
		const { failed, reason, running } = left;
		if (failed.length + running.length === 0) return;
		setNotice({
			descriptor: workbenchMessages.machineMoveLeft,
			lifetime: 'until-press',
			values: {
				failed: failed.length,
				failedNames: formatWorkbenchMachineMoveNames(intl, failed),
				machine: machineName(machine),
				reason,
				running: running.length,
				runningNames: formatWorkbenchMachineMoveNames(intl, running),
			},
		});
	});
	const reportAgentNavigationUnavailable = useMemoizedFn(() => {
		setNotice({
			descriptor: workbenchMessages.workspaceAgentNavigationUnavailable,
			lifetime: 'timed',
		});
	});
	const reportCloseStopAskingNotSaved = useMemoizedFn(() => {
		setNotice({ descriptor: workbenchMessages.closeStopAskingNotSaved, lifetime: 'until-press' });
	});
	const reportWorktreeDefaultsNotSaved = useMemoizedFn(() => {
		setNotice({ descriptor: workbenchMessages.worktreeDefaultsNotSaved, lifetime: 'until-press' });
	});
	const reportUpdateUnavailable = useMemoizedFn(() => {
		setNotice({ descriptor: workbenchMessages.updateUnavailable, lifetime: 'until-press' });
	});
	const reportWorktreeRemovalRefused = useMemoizedFn((cause: WorkbenchWorktreeFailureCause) => {
		setNotice({
			descriptor: workbenchWorktreeFailureDescriptor('remove', cause),
			lifetime: 'until-press',
		});
	});
	const reportUpdateWaiting = useMemoizedFn((reason: WorkbenchUpdateWait, movesItself: boolean) => {
		setNotice({
			descriptor: clientUpdateWaitMessage('window', reason, movesItself),
			lifetime: 'until-press',
		});
	});
	const reportUpdateInstall = useMemoizedFn((state: WorkbenchUpdateInstallState) => {
		if (state === 'installed') {
			setNotice((current) =>
				current?.descriptor === workbenchMessages.updateInstalling ? null : current,
			);
			return;
		}
		setNotice(
			state === 'installing'
				? { descriptor: workbenchMessages.updateInstalling, lifetime: 'until-replaced' }
				: { descriptor: workbenchMessages.updateInstallFailed, lifetime: 'until-press' },
		);
	});
	const reportUpdateFailed = useMemoizedFn((sessionStopped: boolean) => {
		setNotice({
			descriptor: sessionStopped
				? workbenchMessages.updateFailedSessionStopped
				: workbenchMessages.updateFailed,
			lifetime: 'until-press',
		});
	});
	const reportUpdateHostReplacementWithdrawn = useMemoizedFn(() => {
		setNotice({ descriptor: workbenchMessages.updateHostReplacementWithdrawn, lifetime: 'timed' });
	});
	const reportUpdatingMachines = useMemoizedFn((pending: number) => {
		if (pending === 0) {
			setNotice((current) =>
				current?.descriptor === workbenchMessages.updateMachines ? null : current,
			);
			return;
		}
		setNotice({
			descriptor: workbenchMessages.updateMachines,
			lifetime: 'until-replaced',
			values: { count: pending },
		});
	});
	const reportSessionUpdate = useMemoizedFn((offer: WorkbenchSessionUpdateOffer | null) => {
		if (offer === null) {
			setNotice((current) => (isSessionUpdateNotice(current) ? null : current));
			return;
		}
		setNotice(
			offer.state === 'updating'
				? {
						descriptor: workbenchMessages.updateSessionUpdating,
						lifetime: 'until-replaced',
						values: { version: offer.version },
					}
				: {
						descriptor: clientUpdateWaitMessage('session', offer.state, offer.movesItself),
						lifetime: 'until-press',
						values: { sessionVersion: offer.sessionVersion },
					},
		);
	});
	const agentResumeNotices = authority.agentResumeNotices;
	React.useEffect(
		() =>
			agentResumeNotices?.subscribe((resume) => {
				const next = agentNotResumedNotice(intl, resume);
				setNotice((current) =>
					current?.lifetime === 'until-press' || sameWords(current, next) ? current : next,
				);
			}),
		[agentResumeNotices, intl, setNotice],
	);
	/** Tells which terminals are in front of the person now. */
	const readInFront = useMemoizedFn((): ((presentationId: string) => boolean) => {
		const shown = new Set<string>(
			listShownTerminalPresentationIds(projectWorkspaceRuntime, floatingWindows, hiddenDockedAreas),
		);
		// One the large floating window lies over is not in front of the person.
		return (id) => shown.has(id) && !isWorkbenchTerminalUnderFloatingFrame(document, id);
	});
	const agentStartNotices = authority.agentStartNotices;
	const startNoticeFor = useMemoizedFn((failure: WorkbenchAgentStartFailure) =>
		agentStartFailureNotice(intl, failure, authority.agentCatalog, startAgentShortcutLabel),
	);
	React.useEffect(
		() =>
			agentStartNotices?.subscribe((failure) => {
				// The person saw that Agent exit, and mostly had it do so.
				if (failure.reason === 'exited' && readInFront()(failure.presentationId)) return;
				const next = startNoticeFor(failure);
				setNotice((current) =>
					current?.lifetime === 'until-press' || sameWords(current, next) ? current : next,
				);
			}),
		[agentStartNotices, readInFront, startNoticeFor, setNotice],
	);
	const navigationIconRefusals = authority.navigationIcons?.subscribeToRefusals;
	React.useEffect(
		() =>
			navigationIconRefusals?.((refusal) => {
				const next: WorkbenchAuthorityNotice = {
					descriptor: NAVIGATION_ICON_REFUSAL_MESSAGES[refusal.reason],
					lifetime: 'timed',
				};
				setNotice((current) =>
					current?.lifetime === 'until-press' || sameWords(current, next) ? current : next,
				);
			}),
		[navigationIconRefusals, setNotice],
	);
	const agentConfirmations = authority.agentConfirmations;
	React.useEffect(() => {
		if (agentConfirmations === undefined) return undefined;
		const news = createWorkbenchAgentConfirmationNews();
		const read = (): void => {
			const next = news(agentConfirmations.getSnapshot(), readInFront());
			if (next === null) return;
			// As in the TUI, a newer answer replaces an older one and nothing else still being read.
			setNotice((current) =>
				current === null || isWorkbenchAgentConfirmationAllowedNotice(current) ? next : current,
			);
		};
		read();
		return agentConfirmations.subscribe(read);
	}, [agentConfirmations, readInFront, setNotice]);
	const reportSessionSwitcherFailure = useMemoizedFn(
		({ descriptor, values }: WorkbenchSessionSwitcherNotice) => {
			setNotice(
				values === undefined
					? { descriptor, lifetime: 'until-press' }
					: { descriptor, lifetime: 'until-press', values },
			);
		},
	);
	const withdrawDirectoryRefusal = useMemoizedFn(() => {
		setNotice((current) =>
			current !== null && isWorkbenchDirectoryRefusalNotice(current) ? null : current,
		);
	});
	const withdrawWorktreeRefusal = useMemoizedFn(() => {
		setNotice((current) =>
			current !== null && isWorkbenchWorktreeRefusalNotice(current) ? null : current,
		);
	});
	React.useEffect(() => {
		if (notice === null || notice.lifetime === 'until-replaced') return undefined;
		if (notice.lifetime === 'timed') {
			const expiry = setTimeout(() => setNotice(null), TIMED_NOTICE_MILLISECONDS);
			return () => clearTimeout(expiry);
		}
		const dismiss = (): void => setNotice(null);
		window.addEventListener('keydown', dismiss, true);
		window.addEventListener('pointerdown', dismiss, true);
		const stopPages = webPages?.listen((event) => {
			if (event.kind === 'pressed') dismiss();
		});
		return () => {
			window.removeEventListener('keydown', dismiss, true);
			window.removeEventListener('pointerdown', dismiss, true);
			stopPages?.();
		};
	}, [notice, setNotice, webPages]);
	return {
		authority: reportingAuthority,
		progress: activities,
		track,
		notice:
			notice === null
				? null
				: {
						message: intl.formatMessage(notice.descriptor, notice.values),
						persistent: notice.lifetime === 'until-press',
						updateStanding: UPDATE_STANDING_DESCRIPTORS.has(notice.descriptor) || undefined,
					},
		machineName,
		reportActionOutcome,
		reportAgentNavigationUnavailable,
		reportCloseStopAskingNotSaved,
		reportWorktreeDefaultsNotSaved,
		reportDuplicationStopped,
		reportMachineMove,
		reportSessionSwitcherFailure,
		reportSessionUpdate,
		reportUpdateFailed,
		reportUpdateHostReplacementWithdrawn,
		reportUpdateInstall,
		reportUpdateUnavailable,
		reportWorktreeRemovalRefused,
		reportUpdateWaiting,
		reportUpdatingMachines,
		withdrawDirectoryRefusal,
		withdrawWorktreeRefusal,
	};
}

const SESSION_UPDATE_DESCRIPTORS: ReadonlySet<WorkbenchAuthorityNotice['descriptor']> = new Set([
	workbenchMessages.updateSessionUpdating,
	...SESSION_UPDATE_WAIT_MESSAGES,
]);

const UPDATE_STANDING_DESCRIPTORS: ReadonlySet<WorkbenchAuthorityNotice['descriptor']> = new Set([
	workbenchMessages.updateFailed,
	workbenchMessages.updateInstallFailed,
	workbenchMessages.updateInstalling,
	workbenchMessages.updateMachines,
	...SESSION_UPDATE_DESCRIPTORS,
	...WINDOW_UPDATE_WAIT_MESSAGES,
]);

function isSessionUpdateNotice(notice: WorkbenchAuthorityNotice | null): boolean {
	return notice !== null && SESSION_UPDATE_DESCRIPTORS.has(notice.descriptor);
}
