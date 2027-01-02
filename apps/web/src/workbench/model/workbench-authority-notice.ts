import type { ActionResult } from '@orchbee/actions';
import {
	workbenchMessages,
	type sessionSwitcherMessages,
	type webPageMessages,
} from '@orchbee/i18n';

import {
	collectPanelLeaves,
	findPanel,
	getTerminalDisplayTitle,
	panelContentId,
	panelContentTitle,
	panelTerminalPresentations,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type {
	WorkbenchAreaChange,
	WorkbenchAuthorityClosure,
	WorkbenchAuthorityCreation,
	WorkbenchTabDuplicationStop,
} from '../types/workbench-authority';
import type {
	WorkbenchConfiguredCommandOutcome,
	WorkbenchConfiguredCommandRefusal,
} from '../types/workbench-configured-commands';
import type {
	WorkbenchWorktreeCommand,
	WorkbenchWorktreeOutcome,
} from '../types/workbench-worktrees';
import { nativePath } from '../utils/nativePath';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';
import {
	readWorkbenchDirectoryRefusal,
	type WorkbenchDirectoryRefusal,
} from './readWorkbenchDirectoryRefusal';
import { workbenchWorktreeFailureMessage } from './workbench-worktree-failure';

export interface WorkbenchAuthorityNotice {
	readonly descriptor:
		| (typeof sessionSwitcherMessages)[keyof typeof sessionSwitcherMessages]
		| (typeof webPageMessages)[keyof typeof webPageMessages]
		| (typeof workbenchMessages)[keyof typeof workbenchMessages];
	/**
	 * `until-press` is what the person has to act on. `until-replaced` describes work still running,
	 * so a press does not end it. A `timed` notice never replaces one that stays until a press.
	 */
	readonly lifetime: 'timed' | 'until-press' | 'until-replaced';
	readonly values?: Readonly<Record<string, number | string>>;
}

const CONFIGURED_COMMAND_REFUSALS = {
	busy: workbenchMessages.configuredCommandBusy,
	conflict: workbenchMessages.configuredCommandConflict,
	denied: workbenchMessages.configuredCommandDenied,
	'invalid-intent': workbenchMessages.configuredCommandInvalidIntent,
	'not-found': workbenchMessages.configuredCommandNotFound,
	'session-mismatch': workbenchMessages.configuredCommandSessionMismatch,
	'source-exited': workbenchMessages.configuredCommandSourceExited,
	'stale-source': workbenchMessages.configuredCommandStaleSource,
	unavailable: workbenchMessages.configuredCommandUnavailable,
} as const satisfies Record<
	WorkbenchConfiguredCommandRefusal,
	WorkbenchAuthorityNotice['descriptor']
>;

/**
 * How a configured command ended, naming it, for as long as the TUI's status line says so. A command
 * that started says nothing: success has no notice.
 */
export function workbenchConfiguredCommandNotice(
	command: string,
	outcome: WorkbenchConfiguredCommandOutcome,
): WorkbenchAuthorityNotice | null {
	if (outcome.kind === 'accepted') return null;
	const descriptors = {
		failed: workbenchMessages.configuredCommandFailed,
		unknown: workbenchMessages.configuredCommandUnknown,
	} as const;
	return {
		descriptor:
			outcome.kind === 'refused'
				? CONFIGURED_COMMAND_REFUSALS[outcome.reason]
				: descriptors[outcome.kind],
		lifetime: 'timed',
		values: { command },
	};
}

/** What is closing, read before it closes, since the words outlive the thing they name. */
type WorkbenchCloseSubject =
	| { readonly kind: 'child'; readonly label: string }
	| { readonly kind: 'panel'; readonly label: string }
	| { readonly kind: 'project'; readonly label: string }
	| { readonly kind: 'tab'; readonly label: string }
	| { readonly kind: 'tabs' }
	| { readonly kind: 'workspace'; readonly label: string; readonly workspaceId: string };

function tabSubject(
	runtime: WorkbenchProjectWorkspaceRuntime,
	terminalContextId: string,
	tabId: string,
): WorkbenchCloseSubject {
	return {
		kind: 'tab',
		label:
			runtime
				.getTerminalContext(terminalContextId)
				?.tabModel.getSnapshot()
				.tabs.find((tab) => tab.id === tabId)?.title ?? '',
	};
}

function panelSubject(
	runtime: WorkbenchProjectWorkspaceRuntime,
	terminalContextId: string,
	tabId: string,
	panelId: string,
): WorkbenchCloseSubject {
	const tab = runtime
		.getTerminalContext(terminalContextId)
		?.panelWorkspaceStore.getSnapshot()
		.tabs.find((candidate) => candidate.tabId === tabId);
	const panel = tab === undefined ? null : findPanel(tab.root, panelId);
	return {
		kind: 'panel',
		label: panel === null ? '' : panelContentTitle(panel.content),
	};
}

/**
 * A Panel's content, which closes as its Panel does: a Tab's last Panel closes as its Tab does, any
 * other leaves alone.
 */
function contentSubject(
	runtime: WorkbenchProjectWorkspaceRuntime,
	closure: Extract<
		WorkbenchAuthorityClosure,
		{ readonly type: 'content-close' | 'content-close-if-idle' }
	>,
): WorkbenchCloseSubject {
	const { contentId, panelId, tabId, terminalContextId } = closure;
	const tab = runtime
		.getTerminalContext(terminalContextId)
		?.panelWorkspaceStore.getSnapshot()
		.tabs.find((candidate) => candidate.tabId === tabId);
	const panel = tab === undefined ? null : findPanel(tab.root, panelId);
	if (panel !== null && closesTab(runtime, terminalContextId, tabId)) {
		return tabSubject(runtime, terminalContextId, tabId);
	}
	const content =
		panel !== null && panelContentId(panel.content) === contentId ? panel.content : undefined;
	return { kind: 'panel', label: content === undefined ? '' : panelContentTitle(content) };
}

/** One child terminal of a Panel, whose close leaves its Panel and Tab in place. */
function childSubject(
	runtime: WorkbenchProjectWorkspaceRuntime,
	terminalContextId: string,
	tabId: string,
	panelId: string,
	presentationId: string,
): WorkbenchCloseSubject {
	const tab = runtime
		.getTerminalContext(terminalContextId)
		?.panelWorkspaceStore.getSnapshot()
		.tabs.find((candidate) => candidate.tabId === tabId);
	const panel = tab === undefined ? null : findPanel(tab.root, panelId);
	const child = (panel === null ? [] : panelTerminalPresentations(panel)).find(
		(candidate) => candidate.presentationId === presentationId,
	);
	return { kind: 'child', label: child === undefined ? '' : getTerminalDisplayTitle(child) };
}

/** Whether the Panel is its Tab's last, whose close takes the Tab with it. */
function closesTab(
	runtime: WorkbenchProjectWorkspaceRuntime,
	terminalContextId: string,
	tabId: string,
): boolean {
	const tab = runtime
		.getTerminalContext(terminalContextId)
		?.panelWorkspaceStore.getSnapshot()
		.tabs.find((candidate) => candidate.tabId === tabId);
	return tab !== undefined && collectPanelLeaves(tab.root).length === 1;
}

export function readWorkbenchCloseSubject(
	closure: WorkbenchAuthorityClosure,
	runtime: WorkbenchProjectWorkspaceRuntime,
): WorkbenchCloseSubject {
	switch (closure.type) {
		case 'panel-close':
		case 'panel-close-if-idle':
			if (closure.presentationId !== undefined) {
				return childSubject(
					runtime,
					closure.terminalContextId,
					closure.tabId,
					closure.panelId,
					closure.presentationId,
				);
			}
			return closesTab(runtime, closure.terminalContextId, closure.tabId)
				? tabSubject(runtime, closure.terminalContextId, closure.tabId)
				: panelSubject(runtime, closure.terminalContextId, closure.tabId, closure.panelId);
		case 'content-close':
		case 'content-close-if-idle':
			return contentSubject(runtime, closure);
		case 'project-workspaces-close':
			return {
				kind: 'project',
				label:
					runtime.getSnapshot().projects.find((project) => project.id === closure.projectId)
						?.name ?? '',
			};
		case 'tabs-close':
		case 'tabs-close-if-idle': {
			const [only, ...others] = closure.tabIds;
			if (only === undefined || others.length > 0) {
				return { kind: 'tabs' };
			}
			return tabSubject(runtime, closure.terminalContextId, only);
		}
		case 'workspace-close':
		case 'workspace-close-if-idle':
			return {
				kind: 'workspace',
				label:
					runtime.getSnapshot().workspaces.find((workspace) => workspace.id === closure.workspaceId)
						?.name ?? '',
				workspaceId: closure.workspaceId,
			};
	}
}

/**
 * What to say while a close runs. A Panel that is not its Tab's last settles on acceptance, so it
 * never shows this.
 */
export function workbenchCloseProgressNotice(
	subject: WorkbenchCloseSubject,
): WorkbenchAuthorityNotice | null {
	const lifetime = 'until-replaced';
	switch (subject.kind) {
		case 'child':
		case 'panel':
			return null;
		case 'project':
			return {
				descriptor: workbenchMessages.projectCloseClosing,
				lifetime,
				values: { label: subject.label },
			};
		case 'tab':
			return {
				descriptor: workbenchMessages.tabCloseClosing,
				lifetime,
				values: { label: subject.label },
			};
		case 'tabs':
			return { descriptor: workbenchMessages.tabCloseSetProgress, lifetime };
		case 'workspace':
			return {
				descriptor: workbenchMessages.workspaceCloseClosing,
				lifetime,
				values: { label: subject.label },
			};
	}
}

/** The question was withdrawn because what it described changed. */
export function workbenchCloseWithdrawnNotice(
	closure: WorkbenchAuthorityClosure,
): WorkbenchAuthorityNotice {
	return {
		descriptor:
			closure.type === 'panel-close' ||
			closure.type === 'panel-close-if-idle' ||
			closure.type === 'tabs-close' ||
			closure.type === 'tabs-close-if-idle'
				? workbenchMessages.tabCloseCancelled
				: workbenchMessages.workspaceCloseChanged,
		lifetime: 'timed',
	};
}

/**
 * A close that ended any other way than its removal: Orchbee refused or gave up, or its status could
 * no longer be read. One sentence says so, without a reason, until the next press; what was closing
 * is back, and closing it again asks as usual.
 */
function closeFailedNotice(label: string): WorkbenchAuthorityNotice {
	return {
		descriptor: workbenchMessages.tabCloseFailed,
		lifetime: 'until-press',
		values: { label },
	};
}

/**
 * A close, a move of a page or a removal that a page refused without answering whether it may be
 * left, so nobody could be asked to leave it.
 */
export const WORKBENCH_PAGE_LEAVE_UNANSWERED_NOTICE: WorkbenchAuthorityNotice = {
	descriptor: workbenchMessages.contentLeaveUnanswered,
	lifetime: 'until-press',
};

/**
 * What a finished close says. A request for confirmation says nothing, because the question follows
 * it, and a finished close says nothing either: what closed has left the screen.
 */
export function workbenchCloseResultNotice(
	subject: WorkbenchCloseSubject,
	result: ActionResult<void>,
): WorkbenchAuthorityNotice | null {
	if (
		result.kind === 'completed' ||
		result.kind === 'cancelled' ||
		result.kind === 'unchanged' ||
		result.kind === 'unsupported' ||
		(result.kind === 'blocked' && result.code === 'confirmation-required') ||
		// The person is asked about the page that refused it, or told that it did not answer.
		(result.kind === 'blocked' && result.code === 'page-unsaved')
	) {
		return null;
	}
	// The Session keeps a file another window holds unsaved, so the words say where to settle it.
	if (result.kind === 'blocked' && result.code === 'content-unsaved') {
		return { descriptor: workbenchMessages.contentCloseUnsavedElsewhere, lifetime: 'until-press' };
	}
	// A Session started by 0.1.0-beta.34 or earlier closes one child of a Panel at a time, so the
	// words say to close it again.
	if (subject.kind === 'child' && result.kind === 'blocked' && result.code === 'terminal-busy') {
		return {
			descriptor: workbenchMessages.panelChildTerminalCloseBusy,
			lifetime: 'timed',
			values: { name: subject.label },
		};
	}
	if (subject.kind === 'tabs') {
		// A set the authority did not take closed nothing; one it took may still be closing.
		return result.kind === 'blocked'
			? { descriptor: workbenchMessages.tabCloseNotApplied, lifetime: 'timed' }
			: { descriptor: workbenchMessages.tabCloseSetStopped, lifetime: 'until-press' };
	}
	if (subject.kind === 'project' || subject.kind === 'workspace') {
		if (result.kind === 'blocked' && result.code === 'scope-changed') {
			return { descriptor: workbenchMessages.workspaceCloseChanged, lifetime: 'timed' };
		}
		if (result.kind === 'failed' && result.failure.code === 'outcome-unknown') {
			return {
				descriptor: workbenchMessages.workspaceSetupOutcomeUnknown,
				lifetime: 'until-press',
			};
		}
	}
	// A Tab or Panel whose close lost its outcome is back, so it settled that the close did not happen.
	return closeFailedNotice(subject.label);
}

/** Only a refusal or an unknown outcome needs words: a committed change shows in the Workbench. */
function failureNotice(
	result: ActionResult<unknown>,
	notApplied: WorkbenchAuthorityNotice['descriptor'],
	stale: WorkbenchAuthorityNotice['descriptor'],
): WorkbenchAuthorityNotice | null {
	if (result.kind === 'blocked' && result.code === 'launch-request-too-large') {
		return { descriptor: workbenchMessages.launchRequestTooLarge, lifetime: 'until-press' };
	}
	// The Session's terminal bound frees only as terminals close, so the words name that step.
	if (result.kind === 'failed' && result.failure.code === 'terminal-limit-reached') {
		return { descriptor: workbenchMessages.terminalLimitReached, lifetime: 'until-press' };
	}
	// A person disconnected the Workspace's machine, so the words say where to connect it.
	if (result.kind === 'failed' && result.failure.code === 'machine-disconnected') {
		return { descriptor: workbenchMessages.machineDisconnected, lifetime: 'until-press' };
	}
	switch (result.kind) {
		case 'blocked':
			return {
				descriptor: result.code === 'revision-mismatch' ? stale : notApplied,
				lifetime: 'until-press',
			};
		case 'failed':
			return {
				descriptor:
					result.failure.code === 'outcome-unknown'
						? workbenchMessages.workspaceSetupOutcomeUnknown
						: notApplied,
				lifetime: 'until-press',
			};
		case 'cancelled':
		case 'completed':
		case 'unchanged':
		case 'unsupported':
			return null;
	}
}

export function workbenchFailureNotice(
	result: ActionResult<unknown>,
): WorkbenchAuthorityNotice | null {
	return failureNotice(
		result,
		workbenchMessages.workspaceSetupNotApplied,
		workbenchMessages.workspaceSetupStale,
	);
}

/** A refusal or failure of one Action, in the words the TUI gives for that Action. */
export function workbenchNamedFailureNotice(
	result: ActionResult<unknown>,
	descriptor: WorkbenchAuthorityNotice['descriptor'],
): WorkbenchAuthorityNotice | null {
	return failureNotice(result, descriptor, descriptor);
}

/**
 * A refusal or failure of a split, or of a move that puts something beside a Panel or an Area,
 * which `resource-limit` refuses when its place is split too many times.
 */
export function workbenchSplitFailureNotice(
	result: ActionResult<unknown>,
	descriptor: WorkbenchAuthorityNotice['descriptor'],
): WorkbenchAuthorityNotice | null {
	return result.kind === 'blocked' && result.code === 'resource-limit'
		? { descriptor: workbenchMessages.splitLimit, lifetime: 'until-press' }
		: workbenchNamedFailureNotice(result, descriptor);
}

/**
 * What a Change machine says when it did not apply, as the TUI says it. A terminal's change that asks
 * first says nothing, since its question shows; one whose machine is not connected says how to
 * connect it, as the CLI does, and a Workspace's also says it has no folder there yet, since one it
 * used there would have taken it all the same; one the Session has no room for says so.
 */
export function workbenchMachineChangeFailureNotice(
	result: ActionResult<unknown>,
	workspace: boolean,
): WorkbenchAuthorityNotice | null {
	if (result.kind === 'blocked' && result.code === 'confirmation-required') return null;
	if (
		result.kind === 'failed' &&
		(result.failure.code === 'machine-disconnected' ||
			result.failure.code === 'no-compatible-worker')
	) {
		return {
			descriptor: workspace
				? workbenchMessages.machineChangeDisconnectedNoFolder
				: workbenchMessages.machineChangeDisconnected,
			lifetime: 'until-press',
		};
	}
	if (result.kind === 'failed' && result.failure.code === 'terminal-limit-reached') {
		return { descriptor: workbenchMessages.terminalLimitReached, lifetime: 'until-press' };
	}
	return workbenchNamedFailureNotice(result, workbenchMessages.machineChangeFailed);
}

/** Each disconnected-machine notice beside its words that name the machine. */
const NAMED_MACHINE_NOTICES: ReadonlyMap<
	WorkbenchAuthorityNotice['descriptor'],
	WorkbenchAuthorityNotice['descriptor']
> = new Map<WorkbenchAuthorityNotice['descriptor'], WorkbenchAuthorityNotice['descriptor']>([
	[workbenchMessages.machineDisconnected, workbenchMessages.machineDisconnectedNamed],
	[workbenchMessages.machineChangeDisconnected, workbenchMessages.machineDisconnectedNamed],
	[
		workbenchMessages.machineChangeDisconnectedNoFolder,
		workbenchMessages.machineChangeDisconnectedNoFolderNamed,
	],
]);

/**
 * `notice`, said for `result`, naming the machine that refused it for not being connected, as the
 * TUI's notice names it: the machine `result`'s failure names, by the name `name` gives it. A
 * failure that names no machine, as one on this computer, keeps the words that name none.
 */
export function workbenchRefusedMachineNotice(
	notice: WorkbenchAuthorityNotice | null,
	result: ActionResult<unknown>,
	name: (machine: string) => string,
): WorkbenchAuthorityNotice | null {
	if (notice === null || result.kind !== 'failed') return notice;
	const named = NAMED_MACHINE_NOTICES.get(notice.descriptor);
	const { details } = result.failure;
	const machine =
		typeof details === 'object' &&
		details !== null &&
		'machine' in details &&
		typeof details.machine === 'string'
			? name(details.machine)
			: undefined;
	return named === undefined || machine === undefined
		? notice
		: { descriptor: named, lifetime: notice.lifetime, values: { machine } };
}

/**
 * Refusals another surface already explains: a question asks first, the person kept a page the
 * question about leaving it named, and a repeated press or a newer navigation owns the outcome.
 */
const ACTION_OUTCOMES_SAID_ELSEWHERE: ReadonlySet<string> = new Set([
	'confirmation-required',
	'duplicate-action-execution',
	'page-kept',
	'route-acceptance-replaced',
]);

/** Blocks that mean the Action is not offered right now, not that a change did not apply. */
const ACTION_UNAVAILABLE_CODES: ReadonlySet<string> = new Set([
	'action-unavailable',
	'host-capability-unavailable',
]);

/**
 * What an Action invoked from a control, menu, shortcut, or Search says when it was refused or failed
 * and no surface has said so: the TUI's words for that Action when `named` gives them, else the generic
 * sentence. Cancelled, completed, and unchanged results say nothing: the person chose the outcome, or
 * the Action intends it.
 */
export function workbenchActionOutcomeNotice(
	result: ActionResult<unknown>,
	named?: WorkbenchAuthorityNotice['descriptor'],
): WorkbenchAuthorityNotice | null {
	if (
		result.kind === 'unsupported' ||
		(result.kind === 'blocked' && ACTION_UNAVAILABLE_CODES.has(result.code))
	) {
		return { descriptor: workbenchMessages.actionUnavailable, lifetime: 'until-press' };
	}
	if (result.kind === 'blocked' && ACTION_OUTCOMES_SAID_ELSEWHERE.has(result.code)) return null;
	// A page refused it without answering whether it may be left, so nobody was asked.
	if (result.kind === 'blocked' && result.code === 'page-unsaved') {
		return WORKBENCH_PAGE_LEAVE_UNANSWERED_NOTICE;
	}
	return named === undefined
		? workbenchFailureNotice(result)
		: workbenchNamedFailureNotice(result, named);
}

const DIRECTORY_REFUSAL_NOTICES = {
	'directory-inaccessible': workbenchMessages.workspaceSetupDirectoryRefusedNoticeInaccessible,
	'directory-missing': workbenchMessages.workspaceSetupDirectoryRefusedNoticeMissing,
	'directory-unavailable': workbenchMessages.workspaceSetupDirectoryRefusedNoticeUnavailable,
	'not-a-directory': workbenchMessages.workspaceSetupDirectoryRefusedNoticeNotADirectory,
} as const satisfies Record<WorkbenchDirectoryRefusal, WorkbenchAuthorityNotice['descriptor']>;

/**
 * A creation's refusal. A folder the person named that the Server would not use says why and which
 * folder, in the words the TUI shows under its folder field; a folder field that reopens with the
 * reason withdraws it. A creation that names no folder says the TUI's words for that creation.
 */
export function workbenchCreationFailureNotice(
	creation: WorkbenchAuthorityCreation,
	result: ActionResult<unknown>,
): WorkbenchAuthorityNotice | null {
	const refusal = readWorkbenchDirectoryRefusal(result);
	if (
		refusal === null ||
		(creation.type !== 'project-created' && creation.type !== 'workspace-created-at-path')
	) {
		return creation.type === 'project-created'
			? workbenchFailureNotice(result)
			: workbenchNamedFailureNotice(result, workbenchMessages.workspaceCreateNotApplied);
	}
	return {
		descriptor: DIRECTORY_REFUSAL_NOTICES[refusal],
		lifetime: 'until-press',
		values: { path: creation.path },
	};
}

/** Whether the notice says why a named folder was refused. */
export function isWorkbenchDirectoryRefusalNotice(notice: WorkbenchAuthorityNotice): boolean {
	return Object.values<WorkbenchAuthorityNotice['descriptor']>(DIRECTORY_REFUSAL_NOTICES).includes(
		notice.descriptor,
	);
}

export function workbenchTabsFailureNotice(
	result: ActionResult<unknown>,
): WorkbenchAuthorityNotice | null {
	return failureNotice(
		result,
		workbenchMessages.tabsNotApplied,
		workbenchMessages.workspaceSetupStale,
	);
}

export function workbenchTabCreationFailureNotice(
	result: ActionResult<unknown>,
): WorkbenchAuthorityNotice | null {
	// A changed, removed or unsupported launch profile is fixed in Settings, never by another program.
	if (result.kind === 'blocked' && result.code === 'launch-profile-unavailable') {
		return { descriptor: workbenchMessages.tabCreateProfileUnavailable, lifetime: 'until-press' };
	}
	return failureNotice(
		result,
		workbenchMessages.tabCreateNotCreated,
		workbenchMessages.tabCreateNotCreated,
	);
}

/** A duplication that did not finish, in the TUI's words for duplicating Tabs. */
export function workbenchTabDuplicationFailureNotice(
	result: ActionResult<unknown>,
): WorkbenchAuthorityNotice | null {
	// A changed, removed or unsupported launch profile is fixed in Settings, never by another program.
	if (result.kind === 'blocked' && result.code === 'launch-profile-unavailable') {
		return { descriptor: workbenchMessages.tabCreateProfileUnavailable, lifetime: 'until-press' };
	}
	return workbenchNamedFailureNotice(result, workbenchMessages.tabDuplicationNotCreated);
}

/**
 * A refusal or failure of a move of a content, a Panel, a Tab or an Area, or of a new share of two
 * Areas; one refused because the layout changed elsewhere first says so, since nothing moved.
 */
const AREA_CHANGE_NOT_APPLIED = {
	'area-merge': workbenchMessages.floatingWindowMergeNotApplied,
	'area-relocate': workbenchMessages.areasMoveNotApplied,
	'area-split-ratio': workbenchMessages.areasResizeNotApplied,
	'content-move': workbenchMessages.contentMoveNotApplied,
	'panel-float': workbenchMessages.panelsMoveNotApplied,
	'panel-new-tab': workbenchMessages.panelsMoveNotApplied,
	'panel-to-tab': workbenchMessages.panelsMoveNotApplied,
	'tab-relocate': workbenchMessages.tabsMoveNotApplied,
} as const satisfies Record<WorkbenchAreaChange['type'], unknown>;

/** Whether the change puts what it moves beside a Panel or an Area. */
function addsSplit(change: WorkbenchAreaChange): boolean {
	switch (change.type) {
		case 'content-move':
			return change.destination.kind === 'split';
		case 'tab-relocate':
			return change.destination.kind === 'new-area';
		case 'area-relocate':
		case 'panel-to-tab':
			return true;
		case 'area-merge':
		case 'area-split-ratio':
		case 'panel-float':
		case 'panel-new-tab':
			return false;
	}
}

export function workbenchAreaChangeFailureNotice(
	result: ActionResult<unknown>,
	change: WorkbenchAreaChange,
): WorkbenchAuthorityNotice | null {
	if (result.kind === 'blocked') {
		if (result.code === 'resource-limit' && addsSplit(change)) {
			return workbenchSplitFailureNotice(result, AREA_CHANGE_NOT_APPLIED[change.type]);
		}
		// A Tab another Client pinned or closed after this window placed the drop.
		if (result.code === 'tab-move-order-conflict') {
			return { descriptor: workbenchMessages.tabRowDropPinnedRefused, lifetime: 'until-press' };
		}
		// What this window offered was there as it last saw the layout, so another Client changed it
		// first: a Tab or an Area that left, or a last docked Area of Tabs that another move made so.
		if (
			result.code === 'tab-unavailable' ||
			result.code === 'area-unavailable' ||
			result.code === 'last-docked-area' ||
			result.code === 'split-unavailable'
		) {
			return { descriptor: workbenchMessages.areasStale, lifetime: 'until-press' };
		}
	}
	return failureNotice(result, AREA_CHANGE_NOT_APPLIED[change.type], workbenchMessages.areasStale);
}

export function workbenchPanelsFailureNotice(
	result: ActionResult<unknown>,
): WorkbenchAuthorityNotice | null {
	return failureNotice(
		result,
		workbenchMessages.panelsNotApplied,
		workbenchMessages.panelsNotApplied,
	);
}

export function workbenchSplitRatioFailureNotice(
	result: ActionResult<unknown>,
): WorkbenchAuthorityNotice | null {
	switch (result.kind) {
		case 'blocked':
			return {
				descriptor: workbenchMessages.panelResizeFailed,
				lifetime: 'until-press',
			};
		case 'failed':
			return {
				descriptor:
					result.failure.code === 'outcome-unknown'
						? workbenchMessages.panelResizeOutcomeUnknown
						: workbenchMessages.panelResizeFailed,
				lifetime: 'until-press',
			};
		case 'cancelled':
		case 'completed':
		case 'unchanged':
		case 'unsupported':
			return null;
	}
}

/** A duplication whose last terminal may still be starting has an unknown outcome. */
export function workbenchTabDuplicationStoppedNotice(
	stop: WorkbenchTabDuplicationStop,
): WorkbenchAuthorityNotice {
	return {
		descriptor:
			stop === 'terminal-not-started'
				? workbenchMessages.workspaceSetupOutcomeUnknown
				: workbenchMessages.tabDuplicationNotCreated,
		lifetime: 'timed',
	};
}

/** What a Worktree command says while it runs, until its outcome replaces it. */
export function workbenchWorktreeProgressNotice(
	command: WorkbenchWorktreeCommand,
): WorkbenchAuthorityNotice {
	const descriptors = {
		create: workbenchMessages.worktreeCreating,
		delete: workbenchMessages.worktreeDeleting,
		open: workbenchMessages.worktreeOpening,
		remove: workbenchMessages.worktreeRemoving,
		resume: workbenchMessages.worktreeRemoving,
	} as const;
	const opens = command.kind === 'create' && command.onDisk === true;
	return { descriptor: descriptors[opens ? 'open' : command.kind], lifetime: 'until-replaced' };
}

const BRANCH_OUTCOMES = {
	failed: workbenchMessages.worktreeBranchFailed,
	moved: workbenchMessages.worktreeBranchMoved,
	unknown: workbenchMessages.worktreeBranchUnknown,
} as const;

/**
 * What a settled Worktree command says. An opened Worktree shows as its Workspace and a removal as
 * the Workspace leaving, so success says nothing, unless a branch it was asked to delete stayed or
 * may have, or the folder that held several worktrees did. A failure stays until a press, so a
 * stopped removal keeps its cause in view; a removal Git refused for changes the person was not
 * shown says nothing, as its Action asks again.
 */
export function workbenchWorktreeOutcomeNotice(
	command: WorkbenchWorktreeCommand,
	outcome: WorkbenchWorktreeOutcome,
): WorkbenchAuthorityNotice | null {
	switch (outcome.kind) {
		case 'opened':
			return null;
		case 'removed':
			for (const { branch, outcome: became } of outcome.branches) {
				if (became === 'deleted') continue;
				return {
					descriptor: BRANCH_OUTCOMES[became],
					lifetime: 'until-press',
					values: { branch },
				};
			}
			return outcome.folderKept && (command.kind === 'delete' || command.kind === 'remove')
				? {
						descriptor: workbenchMessages.worktreeFolderKept,
						lifetime: 'until-press',
						values: { path: nativePath(command.path) },
					}
				: null;
		case 'unknown':
			return { descriptor: workbenchMessages.worktreeOutcomeUnknown, lifetime: 'until-press' };
		case 'failed':
			if (
				(command.kind === 'delete' || command.kind === 'remove') &&
				command.force !== true &&
				outcome.cause === 'dirty'
			) {
				return null;
			}
			// The person is asked about the page that refused it, or told that it did not answer.
			if (outcome.cause === 'page-unsaved') return null;
			return {
				...workbenchWorktreeFailureMessage(command, outcome),
				lifetime: 'until-press',
			};
	}
}

const CREATION_REFUSALS: ReadonlySet<WorkbenchAuthorityNotice['descriptor']> = new Set([
	workbenchMessages.worktreeBranchCheckedOut,
	workbenchMessages.worktreeCreateRefused,
	workbenchMessages.worktreeCreateRefusedIn,
	workbenchMessages.worktreeFolderTaken,
]);

/** Whether the notice says why Git refused a creation, which the New Branch form then shows itself. */
export function isWorkbenchWorktreeRefusalNotice(notice: WorkbenchAuthorityNotice): boolean {
	return CREATION_REFUSALS.has(notice.descriptor);
}
