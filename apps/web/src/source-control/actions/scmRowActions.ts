import {
	createTypedActionRuntime,
	defineAction,
	type ActionAvailability,
	type ActionCatalogId,
	type ActionConfirmation,
	type ActionDisposable,
	type ActionExecution,
	type ActionExecutionContext,
	type ActionInputFor,
	type ActionInvocationSource,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type ActionSignature,
	type TypedActionRuntime,
} from '@orchbee/actions';
import {
	codeEditorMessages,
	fileExplorerMessages,
	fileSearchMessages,
	sourceControlMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { z } from 'zod';

import { FILE_OVERLAY_ACTION_IDS } from '../../file-overlay';
import {
	filePathKey,
	isFilePathWithin,
	type DesktopLocalFileHost,
	type FileError,
	type FileResource,
	type FileWorkspaceSession,
	type GitMutationOutput,
} from '../../file-session';
import {
	scmChangeOpening,
	scmHeadFileTab,
	scmMainCheckoutComparison,
} from '../model/scm-change-sides';
import {
	isScmUntracked,
	scmDiscardQuestion,
	scmPermanentDeleteQuestion,
	type ScmCurrentChange,
} from '../model/scm-discard';
import { SCM_GIT_COMMAND_TITLES, scmGitActionId } from '../model/scm-git-command';
import type { ScmRowCommand } from '../model/scm-menus';
import {
	SCM_GROUP_IDS,
	type ScmGroupId,
	type ScmResource,
	type ScmResourceStatus,
} from '../model/scm-resource';
import type { ScmChangeTarget, ScmRowTarget } from '../model/scm-row-target';
import type { SourceControlModel } from '../model/SourceControlModel';
import { pathsByRepository, scmGitRun } from '../model/scm-git-run';
import { runScmChange } from '../model/runScmChange';
import { scmStaging } from '../model/scmStaging';
import type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlQuestions,
	SourceControlTerminals,
	SourceControlTextFiles,
} from '../types/source-control-ports';
import { ignoreScmPaths } from '../utils/ignoreScmPaths';
import { runWithSessionKept } from '../utils/runWithSessionKept';
import { SCM_GIT_CATEGORY, SCM_VIEW_CATEGORY } from './scm-action-categories';
import { openScmTab, type ScmOpenTabInput } from './openScmTab';
import { scmActionInput } from './scmActionInput';

const OPEN_FILE = FILE_OVERLAY_ACTION_IDS.openFile;

const SCM_ROW_ACTION_IDS = {
	closeOtherRepositories: 'source-control.repository.close-others',
	closeRepository: 'source-control.repository.close',
	collapseAll: 'source-control.group.collapse-all',
	compareWithWorkspace: 'source-control.changes.compare-with-workspace',
	deletePermanently: 'source-control.changes.delete-permanently',
	discard: 'source-control.changes.discard',
	discardAll: 'source-control.group.discard-all',
	ignore: 'source-control.changes.ignore',
	insertPaths: 'source-control.changes.insert-paths',
	openHeadFile: 'source-control.changes.open-head-file',
	openInTerminal: 'source-control.repository.open-in-terminal',
	revealInExplorer: 'source-control.changes.reveal-in-explorer',
	revealInOS: 'source-control.changes.reveal-in-os',
	stage: 'source-control.changes.stage',
	stageAll: 'source-control.group.stage-all',
	stageAllMerge: 'source-control.group.stage-all-merge',
	unstage: 'source-control.changes.unstage',
	unstageAll: 'source-control.group.unstage-all',
	viewChanges: 'source-control.group.view-changes',
	viewStagedChanges: 'source-control.group.view-staged-changes',
} as const;

interface ScmChangesInput {
	readonly changes: readonly ScmChangeTarget[];
}

interface ScmGroupInput {
	readonly group: ScmGroupId;
	readonly repository: string;
}

interface ScmRepositoriesInput {
	readonly repositories: readonly string[];
}

interface ScmRowActionCatalog {
	readonly [SCM_ROW_ACTION_IDS.closeOtherRepositories]: ActionSignature<ScmRepositoriesInput>;
	readonly [SCM_ROW_ACTION_IDS.closeRepository]: ActionSignature<ScmRepositoriesInput>;
	readonly [SCM_ROW_ACTION_IDS.collapseAll]: ActionSignature<ScmGroupInput>;
	readonly [SCM_ROW_ACTION_IDS.compareWithWorkspace]: ActionSignature<ScmChangesInput>;
	readonly [SCM_ROW_ACTION_IDS.deletePermanently]: ActionSignature<ScmChangesInput>;
	readonly [SCM_ROW_ACTION_IDS.discard]: ActionSignature<ScmChangesInput>;
	readonly [SCM_ROW_ACTION_IDS.discardAll]: ActionSignature<ScmGroupInput>;
	readonly [SCM_ROW_ACTION_IDS.ignore]: ActionSignature<ScmChangesInput>;
	readonly [SCM_ROW_ACTION_IDS.insertPaths]: ActionSignature<ScmChangesInput>;
	readonly [SCM_ROW_ACTION_IDS.openHeadFile]: ActionSignature<ScmChangesInput>;
	readonly [SCM_ROW_ACTION_IDS.openInTerminal]: ActionSignature<ScmRepositoriesInput>;
	readonly [SCM_ROW_ACTION_IDS.revealInExplorer]: ActionSignature<ScmChangesInput>;
	readonly [SCM_ROW_ACTION_IDS.revealInOS]: ActionSignature<ScmChangesInput>;
	readonly [SCM_ROW_ACTION_IDS.stage]: ActionSignature<ScmChangesInput>;
	readonly [SCM_ROW_ACTION_IDS.stageAll]: ActionSignature<ScmGroupInput>;
	readonly [SCM_ROW_ACTION_IDS.stageAllMerge]: ActionSignature<ScmGroupInput>;
	readonly [SCM_ROW_ACTION_IDS.unstage]: ActionSignature<ScmChangesInput>;
	readonly [SCM_ROW_ACTION_IDS.unstageAll]: ActionSignature<ScmGroupInput>;
	readonly [SCM_ROW_ACTION_IDS.viewChanges]: ActionSignature<ScmGroupInput>;
	readonly [SCM_ROW_ACTION_IDS.viewStagedChanges]: ActionSignature<ScmGroupInput>;
}

type ScmRowActionId = ActionCatalogId<ScmRowActionCatalog>;

/** Each Action's title, which its menu rows and buttons show. */
const SCM_ROW_ACTION_TITLES = {
	[SCM_ROW_ACTION_IDS.closeOtherRepositories]: sourceControlMessages.closeOtherRepositories,
	[SCM_ROW_ACTION_IDS.closeRepository]: sourceControlMessages.closeRepository,
	[SCM_ROW_ACTION_IDS.collapseAll]: sourceControlMessages.collapseAll,
	[SCM_ROW_ACTION_IDS.compareWithWorkspace]: sourceControlMessages.compareWithWorkspace,
	[SCM_ROW_ACTION_IDS.deletePermanently]: sourceControlMessages.deletePermanently,
	[SCM_ROW_ACTION_IDS.discard]: sourceControlMessages.discard,
	[SCM_ROW_ACTION_IDS.discardAll]: sourceControlMessages.discardAll,
	[SCM_ROW_ACTION_IDS.ignore]: sourceControlMessages.ignore,
	[SCM_ROW_ACTION_IDS.insertPaths]: fileExplorerMessages.insertPaths,
	[SCM_ROW_ACTION_IDS.openHeadFile]: sourceControlMessages.openHeadFile,
	[SCM_ROW_ACTION_IDS.openInTerminal]: fileExplorerMessages.openInTerminal,
	[SCM_ROW_ACTION_IDS.revealInExplorer]: fileSearchMessages.revealInExplorer,
	[SCM_ROW_ACTION_IDS.revealInOS]: fileExplorerMessages.revealInOS,
	[SCM_ROW_ACTION_IDS.stage]: sourceControlMessages.stage,
	[SCM_ROW_ACTION_IDS.stageAll]: sourceControlMessages.stageAll,
	[SCM_ROW_ACTION_IDS.stageAllMerge]: sourceControlMessages.stageAllMerge,
	[SCM_ROW_ACTION_IDS.unstage]: sourceControlMessages.unstage,
	[SCM_ROW_ACTION_IDS.unstageAll]: sourceControlMessages.unstageAll,
	[SCM_ROW_ACTION_IDS.viewChanges]: sourceControlMessages.viewChanges,
	[SCM_ROW_ACTION_IDS.viewStagedChanges]: sourceControlMessages.viewStagedChanges,
} as const satisfies Record<ScmRowActionId, MessageDescriptor>;

/** A title with the values its message takes. */
type ScmRowTitle = MessageDescriptor & {
	readonly values?: Readonly<Record<string, string>> | undefined;
};

/** Reveal in File Explorer, as the computer's system calls it. */
function revealInOSTitle({ system }: DesktopLocalFileHost) {
	return { ...fileExplorerMessages.revealInOS, values: { system } };
}

const PATH = z.string().min(1);
const GROUP = z.enum(SCM_GROUP_IDS);

const CHANGES_INPUT = scmActionInput<ScmChangesInput>(
	'ScmChangesInput',
	'expected-source-control-changes-input',
	z.object({ changes: z.array(z.object({ group: GROUP, path: PATH, repository: PATH })).min(1) }),
);

const GROUP_INPUT = scmActionInput<ScmGroupInput>(
	'ScmGroupInput',
	'expected-source-control-group-input',
	z.object({ group: GROUP, repository: PATH }),
);

const REPOSITORIES_INPUT = scmActionInput<ScmRepositoriesInput>(
	'ScmRepositoriesInput',
	'expected-source-control-repositories-input',
	z.object({ repositories: z.array(PATH).min(1) }),
);

/** A set of repositories as one key, whatever order or repetition names them. */
function repositoriesKey(repositories: readonly string[]): string {
	return [...new Set(repositories)].sort().join('\n');
}

// Changes of one repository queue behind each other, as VS Code queues a repository's operations,
// so a second press waits for the first instead of being turned away.
const CHANGES_EXECUTION = {
	concurrency: 'serialize',
	concurrencyKey: ({ changes }: ScmChangesInput) =>
		repositoriesKey(changes.map(({ repository }) => repository)),
	mode: 'foreground',
} as const;

const GROUP_EXECUTION = {
	concurrency: 'serialize',
	concurrencyKey: ({ repository }: ScmGroupInput) => repository,
	mode: 'foreground',
} as const;

const REPOSITORIES_EXECUTION = {
	concurrency: 'serialize',
	concurrencyKey: ({ repositories }: ScmRepositoriesInput) => repositoriesKey(repositories),
	mode: 'foreground',
} as const;

// Opening only shows what Git already read, so opens run side by side, as VS Code's do.
const OPEN_EXECUTION = {
	concurrency: 'parallel',
	concurrencyKey: () => 'source-control-open',
	mode: 'foreground',
} as const;

const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };
/** The changes moved on between the question and its answer, so nothing ran. */
const STALE: ActionResult<void> = { code: 'stale-target', kind: 'blocked' };

/** The changes of Merge Changes whose files hold conflicts' markers. */
const WITH_CONFLICTS: ReadonlySet<ScmResourceStatus> = new Set(['both-added', 'both-modified']);

/** VS Code's `git.openFile` leaves these out: the working tree holds no file for them. */
const WITHOUT_FILE: ReadonlySet<ScmResourceStatus> = new Set(['deleted', 'index-deleted']);

/** The group's changes in one multi-diff tab, as VS Code's Git opens it, titled `Git: Changes`. */
function multiDiffInput(
	{ intl, session }: ScmRowActionsOptions,
	{ group, repository }: ScmGroupInput,
	reveal: string | null,
	{ focus, preview }: ScmOpenOptions,
): ScmOpenTabInput {
	const title = intl.formatMessage(sourceControlMessages.multiDiffTitle, { group });
	return {
		change: { group, kind: 'multi-diff', repository, reveal, title },
		focus,
		preview,
		terminal: session.terminal,
		workspaceId: session.workspaceId,
	};
}

function shownWhen(condition: boolean): ActionAvailability {
	return condition ? ENABLED : HIDDEN;
}

/** What a question asked about: each change with the status it had. */
function planKey(plan: readonly ScmCurrentChange[]): string {
	return plan
		.map(({ repository, resource }) => `${repository}\0${resource.path}\0${resource.status}`)
		.sort()
		.join('\n');
}

/** An untracked file the trash refused, and why. */
interface ScmRefusedChange {
	readonly change: ScmChangeTarget;
	readonly error: FileError;
}

/**
 * Adds the paths of a clean that the trash refused to `refused`, as changes the person can delete
 * permanently instead, and returns the first other failure. A path already gone counts as cleaned.
 */
function cleanFailure(
	output: GitMutationOutput,
	repository: string,
	refused: ScmRefusedChange[],
): FileError | null {
	if (output.kind !== 'cleaned') return null;
	for (const { error, path } of output.items) {
		if (error === null || error.code === 'not-found') continue;
		if (error.code !== 'trash-failed' && error.code !== 'trash-unavailable') return error;
		refused.push({ change: { group: 'workingTree', path, repository }, error });
	}
	return null;
}

/** A row command on its target: the Action it runs with the input it gives it. */
interface ScmBoundCommand {
	readonly execute: (source: ActionInvocationSource) => ActionExecution;
	readonly resolve: (source: ActionInvocationSource) => ActionAvailability;
	readonly title: ScmRowTitle;
}

const CHANGE_ACTIONS = {
	clean: SCM_ROW_ACTION_IDS.discard,
	ignore: SCM_ROW_ACTION_IDS.ignore,
	'insert-paths': SCM_ROW_ACTION_IDS.insertPaths,
	stage: SCM_ROW_ACTION_IDS.stage,
	unstage: SCM_ROW_ACTION_IDS.unstage,
} as const;

const GROUP_ACTIONS = {
	'clean-all': SCM_ROW_ACTION_IDS.discardAll,
	'collapse-all': SCM_ROW_ACTION_IDS.collapseAll,
	'stage-all': SCM_ROW_ACTION_IDS.stageAll,
	'stage-all-merge': SCM_ROW_ACTION_IDS.stageAllMerge,
	'unstage-all': SCM_ROW_ACTION_IDS.unstageAll,
	'view-changes': SCM_ROW_ACTION_IDS.viewChanges,
	'view-staged-changes': SCM_ROW_ACTION_IDS.viewStagedChanges,
} as const;

/** VS Code's merge conflict commands on a row, which open its file with the side accepted. */
const ACCEPT_COMMANDS = {
	'accept-all-current': {
		side: 'current',
		title: codeEditorMessages.mergeConflictAcceptAllCurrent,
	},
	'accept-all-incoming': {
		side: 'incoming',
		title: codeEditorMessages.mergeConflictAcceptAllIncoming,
	},
} as const;

const REPOSITORY_ACTIONS = {
	close: SCM_ROW_ACTION_IDS.closeRepository,
	'close-others': SCM_ROW_ACTION_IDS.closeOtherRepositories,
	'open-in-terminal': SCM_ROW_ACTION_IDS.openInTerminal,
} as const;

/**
 * The Source Control Action a row command runs. Open File, Open Changes and Accept All run the file
 * overlay's open Action instead, and a worktree's commands the Git menu's.
 */
function commandActionId(command: ScmRowCommand): ScmRowActionId | null {
	switch (command) {
		case 'clean':
		case 'ignore':
		case 'insert-paths':
		case 'stage':
		case 'unstage':
			return CHANGE_ACTIONS[command];
		case 'clean-all':
		case 'collapse-all':
		case 'stage-all':
		case 'stage-all-merge':
		case 'unstage-all':
		case 'view-changes':
		case 'view-staged-changes':
			return GROUP_ACTIONS[command];
		case 'close':
		case 'close-others':
		case 'open-in-terminal':
			return REPOSITORY_ACTIONS[command];
		case 'compare-with-workspace':
			return SCM_ROW_ACTION_IDS.compareWithWorkspace;
		case 'open-head-file':
			return SCM_ROW_ACTION_IDS.openHeadFile;
		case 'reveal-in-explorer':
			return SCM_ROW_ACTION_IDS.revealInExplorer;
		case 'reveal-in-os':
			return SCM_ROW_ACTION_IDS.revealInOS;
		case 'accept-all-current':
		case 'accept-all-incoming':
		case 'delete-worktree':
		case 'open-change':
		case 'open-file':
		case 'open-worktree':
			return null;
	}
}

/** How a file opens, as VS Code's `pinned` and `preserveFocus` open an editor. */
interface ScmOpenOptions {
	/** Gives the opened file the keys; false leaves them where they are. */
	readonly focus: boolean;
	/** Opens a preview tab, which the next preview replaces. */
	readonly preview: boolean;
}

/**
 * What opening a change's file reaches: the runtime, which runs the file overlay's open Action by
 * its ID as its catalog names it and its validator parses, and the shown Workspace.
 */
interface ScmFileOpening {
	readonly runtime: ActionRuntime;
	/** What the row Actions are registered for; null while the view shows no Workspace. */
	readonly shown: () => ScmRowActionsOptions | null;
}

/** A change as it stands now in the shown Workspace's model; null once it is gone. */
function currentResource(
	{ model }: ScmRowActionsOptions,
	{ group, path, repository }: ScmChangeTarget,
): ScmResource | null {
	const shown = model.state.repositories.find(({ summary }) => summary.repository === repository);
	return shown?.groups?.[group].find((resource) => resource.path === path) ?? null;
}

/**
 * Opens each input in the shown Workspace's file overlay through its open Action, the way views open
 * files, in order, so the last one ends active.
 */
function bindOpen(
	runtime: ActionRuntime,
	scope: ActionScope,
	inputs: readonly ScmOpenTabInput[],
	title: MessageDescriptor,
): ScmBoundCommand | null {
	const [first, ...rest] = inputs;
	if (first === undefined) return null;
	return {
		execute: (source) => {
			let execution = runtime.execute(OPEN_FILE, first, { scope, source });
			for (const input of rest) execution = runtime.execute(OPEN_FILE, input, { scope, source });
			return execution;
		},
		resolve: (source) =>
			runtime.resolveAction(OPEN_FILE, first, { scope, source })?.availability ?? HIDDEN,
		title,
	};
}

/** Opens each path's file pinned, with the keys left in the view; a path named twice opens once. */
function bindOpenFiles(
	{ runtime, shown }: ScmFileOpening,
	scope: ActionScope,
	paths: (options: ScmRowActionsOptions) => readonly string[],
	title: MessageDescriptor,
	acceptConflicts?: 'current' | 'incoming',
): ScmBoundCommand | null {
	const options = shown();
	const rules = options?.model.state.rules ?? null;
	if (options === null || rules === null) return null;
	const { workspaceId } = options.session;
	const inputs = new Map<string, ScmOpenTabInput>();
	for (const path of paths(options)) {
		const key = filePathKey(path, rules);
		if (inputs.has(key)) continue;
		inputs.set(key, {
			acceptConflicts,
			focus: false,
			preview: false,
			resource: { key, path },
			terminal: options.session.terminal,
			workspaceId,
		});
	}
	return bindOpen(runtime, scope, [...inputs.values()], title);
}

/**
 * Opens each change as VS Code's Open Changes does, its diff or the version it shows, or the file
 * itself where that is the working tree's file; changes that are gone or have no side open nothing.
 */
function bindOpenChanges(
	{ runtime, shown }: ScmFileOpening,
	scope: ActionScope,
	changes: readonly ScmChangeTarget[],
	{ focus, preview }: ScmOpenOptions,
): ScmBoundCommand | null {
	const options = shown();
	const rules = options?.model.state.rules ?? null;
	if (options === null || rules === null) return null;
	const { intl, session } = options;
	const inputs = changes.flatMap((change): ScmOpenTabInput[] => {
		const resource = currentResource(options, change);
		const opening =
			resource === null ? null : scmChangeOpening(resource, change.repository, rules, intl);
		return opening === null
			? []
			: [
					{
						...opening,
						focus,
						preview,
						terminal: session.terminal,
						workspaceId: session.workspaceId,
					},
				];
	});
	return bindOpen(runtime, scope, inputs, sourceControlMessages.openChange);
}

function bindRowCommand(
	typed: TypedActionRuntime<ScmRowActionCatalog>,
	opening: ScmFileOpening,
	scope: ActionScope,
	command: ScmRowCommand,
	target: ScmRowTarget,
): ScmBoundCommand | null {
	const bound = <Id extends ScmRowActionId>(
		id: Id,
		input: ActionInputFor<ScmRowActionCatalog, Id>,
	): ScmBoundCommand => ({
		execute: (source) => typed.execute(id, input, { scope, source }),
		resolve: (source) => typed.resolveAction(id, input, { scope, source })?.availability ?? HIDDEN,
		title: SCM_ROW_ACTION_TITLES[id],
	});
	/** The files of the target's changes that `listed` takes, as they stand now. */
	const files =
		(listed: (status: ScmResourceStatus) => boolean) =>
		(options: ScmRowActionsOptions): readonly string[] =>
			(target.kind === 'changes' ? target.changes : []).flatMap((change) => {
				const resource = currentResource(options, change);
				return resource !== null && listed(resource.status) ? [resource.path] : [];
			});
	switch (command) {
		case 'accept-all-current':
		case 'accept-all-incoming': {
			// VS Code parity: merge-conflict.accept.all-current and all-incoming from a row leave the
			// files unsaved, which a session without the edit capability cannot.
			if (opening.shown()?.session.capabilities.has('files-edit') !== true) return null;
			const { side, title } = ACCEPT_COMMANDS[command];
			const conflicted = files((status) => WITH_CONFLICTS.has(status));
			return bindOpenFiles(opening, scope, conflicted, title, side);
		}
		case 'insert-paths': {
			if (target.kind !== 'changes' || target.changes.length === 0) return null;
			const inserts = bound(CHANGE_ACTIONS[command], { changes: target.changes });
			return { ...inserts, title: opening.shown()?.terminals.insertPathsTitle() ?? inserts.title };
		}
		case 'clean':
		case 'ignore':
		case 'stage':
		case 'unstage':
			return target.kind === 'changes' && target.changes.length > 0
				? bound(CHANGE_ACTIONS[command], { changes: target.changes })
				: null;
		case 'clean-all':
		case 'collapse-all':
		case 'stage-all':
		case 'stage-all-merge':
		case 'unstage-all':
		case 'view-changes':
		case 'view-staged-changes':
			return target.kind === 'group'
				? bound(GROUP_ACTIONS[command], { group: target.group, repository: target.repository })
				: null;
		case 'close':
		case 'close-others':
		case 'open-in-terminal':
			return target.kind === 'repositories' && target.repositories.length > 0
				? bound(REPOSITORY_ACTIONS[command], { repositories: target.repositories })
				: null;
		case 'open-file':
			// VS Code parity: git.openFile from a row keeps the keys in the view and pins each file.
			return bindOpenFiles(
				opening,
				scope,
				files((status) => !WITHOUT_FILE.has(status)),
				sourceControlMessages.openFile,
			);
		case 'open-change': {
			if (target.kind !== 'changes') return null;
			// VS Code parity: git.openChange from a row opens the other selected changes, then the one
			// its menu is for, VS Code's first argument, each as a preview that takes the keys.
			const [first, ...rest] = target.changes;
			return first === undefined
				? null
				: bindOpenChanges(opening, scope, [...rest, first], { focus: true, preview: true });
		}
		case 'compare-with-workspace': {
			const [first] = target.kind === 'changes' ? target.changes : [];
			return first === undefined
				? null
				: bound(SCM_ROW_ACTION_IDS.compareWithWorkspace, { changes: [first] });
		}
		case 'delete-worktree':
		case 'open-worktree': {
			// VS Code parity: a repository's command acts on the one its menu is for.
			const [repository] = target.kind === 'repositories' ? target.repositories : [];
			const id = scmGitActionId(command);
			const { runtime } = opening;
			return repository === undefined
				? null
				: {
						execute: (source) => runtime.execute(id, { repository }, { scope, source }),
						resolve: (source) =>
							runtime.resolveAction(id, { repository }, { scope, source })?.availability ?? HIDDEN,
						title: SCM_GIT_COMMAND_TITLES[command],
					};
		}
		case 'open-head-file': {
			const [first] = target.kind === 'changes' ? target.changes : [];
			return first === undefined
				? null
				: bound(SCM_ROW_ACTION_IDS.openHeadFile, { changes: [first] });
		}
		case 'reveal-in-explorer': {
			const [first] = target.kind === 'changes' ? target.changes : [];
			return first === undefined
				? null
				: bound(SCM_ROW_ACTION_IDS.revealInExplorer, { changes: [first] });
		}
		case 'reveal-in-os': {
			const [first] = target.kind === 'changes' ? target.changes : [];
			const localFileHost = opening.shown()?.localFileHost ?? null;
			return first === undefined || localFileHost === null
				? null
				: {
						...bound(SCM_ROW_ACTION_IDS.revealInOS, { changes: [first] }),
						title: revealInOSTitle(localFileHost),
					};
		}
	}
}

/** A row command as a button or menu row shows it. */
interface ScmResolvedRowCommand {
	readonly disabled: boolean;
	readonly title: ScmRowTitle;
}

/** What the view's rows run: their inline buttons and context menu rows. */
export interface ScmRowCommands {
	/**
	 * A command's title, the label of its button; null while it has no Action. A row's buttons stand
	 * for VS Code's inline menu, whose rules `scmRowMenus` already applied, so they resolve on a press.
	 */
	title(command: ScmRowCommand): MessageDescriptor | null;
	/** A command on its target as it shows now; null while it hides or has no Action. */
	resolve(
		command: ScmRowCommand,
		target: ScmRowTarget,
		source: ActionInvocationSource,
	): ScmResolvedRowCommand | null;
	/** Runs a command on its target; null when the command has no Action. */
	run(
		command: ScmRowCommand,
		target: ScmRowTarget,
		source: ActionInvocationSource,
	): ActionExecution | null;
	/**
	 * Opens a change as VS Code's click on its row does: its diff, the version it shows, or the file
	 * itself; null once the change is gone or where it has no side to show.
	 */
	open(
		change: ScmChangeTarget,
		options: ScmOpenOptions,
		source: ActionInvocationSource,
	): ActionExecution | null;
	/**
	 * Opens the change's group in one multi-diff tab scrolled to the change, as VS Code's middle click
	 * on a change does: pinned, with the keys left in the view.
	 */
	openGroup(change: ScmChangeTarget, source: ActionInvocationSource): ActionExecution | null;
}

function rowCommands(
	typed: TypedActionRuntime<ScmRowActionCatalog>,
	opening: ScmFileOpening,
	scope: ActionScope,
): ScmRowCommands {
	return {
		title: (command) => {
			if (command === 'open-file') return sourceControlMessages.openFile;
			const id = commandActionId(command);
			return id === null ? null : SCM_ROW_ACTION_TITLES[id];
		},
		resolve: (command, target, source) => {
			const bound = bindRowCommand(typed, opening, scope, command, target);
			const availability = bound?.resolve(source) ?? HIDDEN;
			if (bound === null || availability.kind === 'hidden') return null;
			return { disabled: availability.kind === 'disabled', title: bound.title };
		},
		run: (command, target, source) =>
			bindRowCommand(typed, opening, scope, command, target)?.execute(source) ?? null,
		// VS Code parity: a change's default command, vscode.diff, or vscode.open without a left side.
		open: (change, options, source) =>
			bindOpenChanges(opening, scope, [change], options)?.execute(source) ?? null,
		openGroup: (change, source) => {
			const shown = opening.shown();
			if (shown === null) return null;
			const input = multiDiffInput(shown, change, change.path, { focus: false, preview: false });
			return (
				bindOpen(opening.runtime, scope, [input], sourceControlMessages.openChange)?.execute(
					source,
				) ?? null
			);
		},
	};
}

/** What the row Actions work with while the view shows a Workspace. */
interface ScmRowActionsOptions {
	readonly gitSessions: SourceControlGitSessions;
	readonly intl: IntlShape;
	/** This computer's file manager; null where it cannot show the Workspace's files. */
	readonly localFileHost: DesktopLocalFileHost | null;
	readonly model: SourceControlModel;
	readonly notifications: SourceControlNotifications;
	readonly questions: SourceControlQuestions;
	/** Shows the Explorer with a file selected. */
	readonly revealInExplorer: (resource: FileResource) => void;
	readonly session: FileWorkspaceSession;
	readonly terminals: SourceControlTerminals;
	readonly textFiles: SourceControlTextFiles;
}

function registerRowActions(
	typed: TypedActionRuntime<ScmRowActionCatalog>,
	runtime: ActionRuntime,
	scope: ActionScope,
	options: ScmRowActionsOptions,
): ActionDisposable {
	const { gitSessions, intl, localFileHost, model, notifications, session, terminals, textFiles } =
		options;
	const { paths: runPaths, settle } = scmGitRun(options);
	let registered = true;
	/** What each open or answered question asked about, by its execution's input. */
	const questions = new WeakMap<object, string>();
	const os = () => model.state.rules?.os ?? 'linux';
	const separator = () => model.state.rules?.separator ?? '/';
	const staging = scmStaging({ ...options, separator });
	const displayed = () => model.state.repositories.map(({ summary }) => summary.repository);
	const groupOf = (repository: string, group: ScmGroupId): readonly ScmResource[] =>
		model.state.repositories.find(({ summary }) => summary.repository === repository)?.groups?.[
			group
		] ?? [];

	/** The targets in `group` that are still changes there, as they stand now. */
	const currentChanges = (
		targets: readonly ScmChangeTarget[],
		group: ScmGroupId,
	): ScmCurrentChange[] => {
		const groups = new Map<string, ReadonlyMap<string, ScmResource>>();
		const changes = new Map<string, ScmCurrentChange>();
		for (const { group: targetGroup, path, repository } of targets) {
			if (targetGroup !== group) continue;
			let resources = groups.get(repository);
			if (resources === undefined) {
				resources = new Map(
					groupOf(repository, group).map((resource) => [resource.path, resource]),
				);
				groups.set(repository, resources);
			}
			const resource = resources.get(path);
			if (resource !== undefined) changes.set(`${repository}\0${path}`, { repository, resource });
		}
		return [...changes.values()];
	};
	const groupChanges = (repository: string, group: ScmGroupId): ScmCurrentChange[] =>
		groupOf(repository, group).map((resource) => ({ repository, resource }));

	const kept = (run: () => Promise<ActionResult<void>>): Promise<ActionResult<void>> =>
		runWithSessionKept(gitSessions, session, run);
	const clean = async (
		mode: 'permanent' | 'trash',
		changes: readonly ScmCurrentChange[],
		refused: ScmRefusedChange[],
		signal: AbortSignal,
	): Promise<FileError | null> => {
		for (const [repository, paths] of pathsByRepository(changes)) {
			const mutation = { mode, op: 'clean', paths, repository } as const;
			const result = await runScmChange(session.git, mutation, signal);
			if (result.kind === 'error') return result.error;
			const failure = cleanFailure(result.value, repository, refused);
			if (failure !== null) return failure;
		}
		return null;
	};
	const stage = async (
		changes: readonly ScmCurrentChange[],
		order: 'conflicts-first' | 'deletions-first',
		context: ActionExecutionContext,
	): Promise<ActionResult<void>> => {
		if (changes.length === 0) return UNCHANGED;
		return kept(() => staging.stage(changes, order, context));
	};
	const unstage = async (
		changes: readonly ScmCurrentChange[],
		context: ActionExecutionContext,
	): Promise<ActionResult<void>> => {
		if (changes.length === 0) return UNCHANGED;
		context.markCommitted();
		return kept(async () => settle(await runPaths('unstage', changes, context.signal)));
	};

	/**
	 * A question about `plan`, remembered for the handler, and withdrawn as soon as the changes it
	 * names move on, as when an Agent edits or stages them while it shows.
	 */
	const ask = (
		input: object,
		plan: readonly ScmCurrentChange[],
		question: ActionConfirmation,
		replan: () => readonly ScmCurrentChange[],
	): ActionConfirmation => {
		const asked = planKey(plan);
		questions.set(input, asked);
		return {
			...question,
			watch: (withdraw) =>
				model.subscribe(() => {
					if (planKey(replan()) !== asked) withdraw();
				}),
		};
	};
	/** Whether `plan` is still what its question asked about. */
	const answered = (input: object, plan: readonly ScmCurrentChange[]): boolean =>
		questions.get(input) === planKey(plan);

	const discard = async (
		context: ActionExecutionContext,
		input: object,
		plan: readonly ScmCurrentChange[],
	): Promise<ActionResult<void>> => {
		if (plan.length === 0) return UNCHANGED;
		if (!answered(input, plan)) return STALE;
		context.markCommitted();
		return kept(async () => {
			const refused: ScmRefusedChange[] = [];
			// VS Code removes the untracked files first, then restores the tracked ones from the index.
			const untracked = plan.filter(({ resource }) => isScmUntracked(resource.status));
			const tracked = plan.filter(({ resource }) => !isScmUntracked(resource.status));
			const failure =
				(await clean('trash', untracked, refused, context.signal)) ??
				(await runPaths('discard', tracked, context.signal));
			const [first] = refused;
			if (failure !== null || first === undefined) return settle(failure);
			// The question is the shown Workspace's; for one left meanwhile, the refusal is only told.
			if (!registered) return settle(first.error);
			typed.execute(
				SCM_ROW_ACTION_IDS.deletePermanently,
				{ changes: refused.map(({ change }) => change) },
				{ scope, source: context.source },
			);
			return COMPLETED;
		});
	};

	const open = (
		context: ActionExecutionContext,
		input: ScmOpenTabInput,
	): Promise<ActionResult<void>> => openScmTab(runtime, scope, context, input);
	const viewChanges = (
		context: ActionExecutionContext,
		input: ScmGroupInput,
	): Promise<ActionResult<void>> | ActionResult<void> => {
		if (groupOf(input.repository, input.group).length === 0) {
			// The Staged Changes group shows only with rows, so only the Changes group is ever empty here.
			if (input.group === 'workingTree') {
				const message = intl.formatMessage(sourceControlMessages.noticeNoChanges);
				void notifications.notify({ message, severity: 'info' });
			}
			return UNCHANGED;
		}
		return open(context, multiDiffInput(options, input, null, { focus: true, preview: true }));
	};
	const openHeadFile = (
		context: ActionExecutionContext,
		{ changes }: ScmChangesInput,
	): Promise<ActionResult<void>> | ActionResult<void> => {
		const [first] = changes;
		const rules = model.state.rules;
		const resource = first === undefined ? null : currentResource(options, first);
		if (first === undefined || resource === null || rules === null) return STALE;
		const tab = scmHeadFileTab(resource, first.repository, rules, intl);
		if (tab === null) {
			const name = resource.path.slice(resource.path.lastIndexOf(rules.separator) + 1);
			const message = intl.formatMessage(sourceControlMessages.noticeHeadUnavailable, { name });
			void notifications.notify({ message, severity: 'warning' });
			return UNCHANGED;
		}
		return open(context, {
			change: tab,
			focus: true,
			preview: false,
			terminal: session.terminal,
			workspaceId: session.workspaceId,
		});
	};

	const compareWithWorkspace = async (
		context: ActionExecutionContext,
		{ changes: [first] }: ScmChangesInput,
	): Promise<ActionResult<void>> => {
		const { repositories, rules } = model.state;
		const summary = repositories.find(
			({ summary: { repository } }) => repository === first?.repository,
		)?.summary;
		const resource = first === undefined ? null : currentResource(options, first);
		if (summary === undefined || resource === null || rules === null) return STALE;
		const comparison = scmMainCheckoutComparison(resource, summary, rules, intl);
		if (comparison === null) return STALE;
		const { path } = comparison.file;
		// The main checkout lies outside the Workspace's files, so asking for its file opens it; the tab
		// that then shows it holds it open itself.
		const found = await session.grants.grant(path, 'diff', context.signal);
		if (found.kind === 'error' && found.error.code === 'cancelled') return { kind: 'cancelled' };
		try {
			const compared = found.kind === 'ok' && found.value?.type === 'file';
			return await open(context, {
				...(compared ? comparison.opening : comparison.alone),
				focus: true,
				preview: true,
				terminal: session.terminal,
				workspaceId: session.workspaceId,
			});
		} finally {
			if (found.kind === 'ok') session.grants.ungrant([path]);
		}
	};

	/** The first change's file, where the Explorer shows it: in the Workspace's root. */
	const explorerFile = ({ changes: [first] }: ScmChangesInput): FileResource | null => {
		const { root, rules } = model.state;
		const path = first === undefined ? undefined : currentResource(options, first)?.path;
		if (path === undefined || rules === null || root === null || root.state === 'none') return null;
		return isFilePathWithin(path, root.path, rules)
			? { key: filePathKey(path, rules), path }
			: null;
	};

	/** Adds a line for each file to its repository's `.gitignore`, whose tab shows it. */
	const ignore = (
		context: ActionExecutionContext,
		changes: readonly ScmCurrentChange[],
	): Promise<ActionResult<void>> | ActionResult<void> => {
		const { rules } = model.state;
		if (changes.length === 0 || rules === null) return UNCHANGED;
		context.markCommitted();
		return kept(async () => {
			let written = true;
			for (const [repository, paths] of pathsByRepository(changes)) {
				const ignored = { paths, repository, rules, session, textFiles };
				const result = await ignoreScmPaths(context, ignored);
				if (result.kind === 'error') return settle(result.error);
				written = written && result.value;
			}
			return written ? COMPLETED : UNCHANGED;
		});
	};

	/** The changes' paths, for the shell of the machine that holds them; null before its rules come. */
	const terminalPaths = ({ changes }: ScmChangesInput) => {
		const { rules } = model.state;
		if (rules === null) return null;
		const paths = changes.flatMap((change) => currentResource(options, change)?.path ?? []);
		return {
			paths: [...new Set(paths)],
			platform: rules.os === 'windows' ? 'windows' : 'posix',
		} as const;
	};

	const discardPlan = ({ changes }: ScmChangesInput) => currentChanges(changes, 'workingTree');
	const discardAllPlan = ({ repository }: ScmGroupInput) => groupChanges(repository, 'workingTree');
	const permanentPlan = ({ changes }: ScmChangesInput) =>
		currentChanges(changes, 'workingTree').filter(({ resource }) =>
			isScmUntracked(resource.status),
		);

	const registrations = [
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: CHANGES_EXECUTION,
				getAvailability: (_context, { changes }) =>
					shownWhen(changes.some(({ group }) => group !== 'index')),
				handler: {
					execute: (context, { changes }) => {
						const unstaged = currentChanges(changes, 'workingTree');
						const merged = currentChanges(changes, 'merge');
						return stage([...unstaged, ...merged], 'conflicts-first', context);
					},
				},
				// VS Code parity: git.stage.
				id: SCM_ROW_ACTION_IDS.stage,
				input: CHANGES_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.stage],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: CHANGES_EXECUTION,
				getAvailability: (_context, { changes }) =>
					shownWhen(changes.some(({ group }) => group === 'index')),
				handler: {
					execute: (context, { changes }) => unstage(currentChanges(changes, 'index'), context),
				},
				// VS Code parity: git.unstage.
				id: SCM_ROW_ACTION_IDS.unstage,
				input: CHANGES_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.unstage],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				confirmation: (input) => {
					const plan = discardPlan(input);
					if (plan.length === 0) return null;
					return ask(input, plan, scmDiscardQuestion(plan, os(), separator()), () =>
						discardPlan(input),
					);
				},
				execution: CHANGES_EXECUTION,
				getAvailability: (_context, { changes }) =>
					shownWhen(changes.some(({ group }) => group === 'workingTree')),
				handler: { execute: (context, input) => discard(context, input, discardPlan(input)) },
				// VS Code parity: git.clean.
				id: SCM_ROW_ACTION_IDS.discard,
				input: CHANGES_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.discard],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				confirmation: (input) => {
					const plan = permanentPlan(input);
					if (plan.length === 0) return null;
					return ask(input, plan, scmPermanentDeleteQuestion(plan.length, os()), () =>
						permanentPlan(input),
					);
				},
				execution: CHANGES_EXECUTION,
				getAvailability: (_context, { changes }) =>
					shownWhen(changes.some(({ group }) => group === 'workingTree')),
				handler: {
					execute: async (context, input): Promise<ActionResult<void>> => {
						const plan = permanentPlan(input);
						if (plan.length === 0) return UNCHANGED;
						if (!answered(input, plan)) return STALE;
						context.markCommitted();
						return kept(async () => settle(await clean('permanent', plan, [], context.signal)));
					},
				},
				// VS Code parity: the permanent deletion VS Code Git's `_clean` offers when the trash fails.
				id: SCM_ROW_ACTION_IDS.deletePermanently,
				input: CHANGES_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.deletePermanently],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: GROUP_EXECUTION,
				getAvailability: (_context, { group }) => shownWhen(group === 'workingTree'),
				handler: {
					execute: (context, { repository }) =>
						stage(groupChanges(repository, 'workingTree'), 'conflicts-first', context),
				},
				// VS Code parity: git.stageAll.
				id: SCM_ROW_ACTION_IDS.stageAll,
				input: GROUP_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.stageAll],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: GROUP_EXECUTION,
				getAvailability: (_context, { group }) => shownWhen(group === 'merge'),
				handler: {
					execute: (context, { repository }) =>
						stage(groupChanges(repository, 'merge'), 'deletions-first', context),
				},
				// VS Code parity: git.stageAllMerge.
				id: SCM_ROW_ACTION_IDS.stageAllMerge,
				input: GROUP_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.stageAllMerge],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: GROUP_EXECUTION,
				getAvailability: (_context, { group }) => shownWhen(group === 'index'),
				handler: {
					execute: (context, { repository }) => {
						const staged = groupChanges(repository, 'index');
						// VS Code resets the whole index, and with it the old name of each staged rename.
						const oldNames = staged.flatMap(({ resource }) =>
							resource.status === 'index-renamed' && resource.original !== null
								? [{ repository, resource: { ...resource, path: resource.original } }]
								: [],
						);
						return unstage([...staged, ...oldNames], context);
					},
				},
				// VS Code parity: git.unstageAll.
				id: SCM_ROW_ACTION_IDS.unstageAll,
				input: GROUP_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.unstageAll],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				confirmation: (input) => {
					const plan = discardAllPlan(input);
					if (plan.length === 0) return null;
					return ask(input, plan, scmDiscardQuestion(plan, os(), separator()), () =>
						discardAllPlan(input),
					);
				},
				execution: GROUP_EXECUTION,
				getAvailability: (_context, { group }) => shownWhen(group === 'workingTree'),
				handler: { execute: (context, input) => discard(context, input, discardAllPlan(input)) },
				// VS Code parity: git.cleanAll.
				id: SCM_ROW_ACTION_IDS.discardAll,
				input: GROUP_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.discardAll],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: OPEN_EXECUTION,
				getAvailability: (_context, { group }) => shownWhen(group === 'workingTree'),
				handler: { execute: viewChanges },
				// VS Code parity: git.viewChanges.
				id: SCM_ROW_ACTION_IDS.viewChanges,
				input: GROUP_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.viewChanges],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: OPEN_EXECUTION,
				getAvailability: (_context, { group }) => shownWhen(group === 'index'),
				handler: { execute: viewChanges },
				// VS Code parity: git.viewStagedChanges.
				id: SCM_ROW_ACTION_IDS.viewStagedChanges,
				input: GROUP_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.viewStagedChanges],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: OPEN_EXECUTION,
				getAvailability: (_context, { changes }) =>
					shownWhen(changes.some(({ group }) => group !== 'merge')),
				handler: { execute: openHeadFile },
				// VS Code parity: git.openHEADFile from a row, which pins the file and warns without one.
				id: SCM_ROW_ACTION_IDS.openHeadFile,
				input: CHANGES_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.openHeadFile],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: OPEN_EXECUTION,
				getAvailability: (_context, { changes }) =>
					shownWhen(changes.some(({ group }) => group !== 'merge')),
				handler: { execute: compareWithWorkspace },
				// VS Code parity: git.compareWithWorkspace, which acts on the row its menu is for.
				id: SCM_ROW_ACTION_IDS.compareWithWorkspace,
				input: CHANGES_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.compareWithWorkspace],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_VIEW_CATEGORY,
				execution: OPEN_EXECUTION,
				getAvailability: (_context, input) => shownWhen(explorerFile(input) !== null),
				handler: {
					execute: (context, input) => {
						const file = explorerFile(input);
						if (file === null) return STALE;
						context.markCommitted();
						options.revealInExplorer(file);
						return COMPLETED;
					},
				},
				// VS Code parity: git.revealInExplorer, which acts on the row its menu is for.
				id: SCM_ROW_ACTION_IDS.revealInExplorer,
				input: CHANGES_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.revealInExplorer],
			}),
		),
		...(localFileHost === null
			? []
			: [
					typed.register(
						scope,
						defineAction({
							category: SCM_VIEW_CATEGORY,
							execution: OPEN_EXECUTION,
							getAvailability: () => ENABLED,
							handler: {
								execute: (context, { changes: [first] }) => {
									const path =
										first === undefined ? undefined : currentResource(options, first)?.path;
									if (path === undefined) return STALE;
									context.markCommitted();
									localFileHost.reveal(path);
									return COMPLETED;
								},
							},
							// VS Code parity: git.revealFileInOS, which acts on the row its menu is for.
							id: SCM_ROW_ACTION_IDS.revealInOS,
							input: CHANGES_INPUT,
							title: revealInOSTitle(localFileHost),
						}),
					),
				]),
		typed.register(
			scope,
			defineAction({
				category: SCM_VIEW_CATEGORY,
				execution: OPEN_EXECUTION,
				getAvailability: (_context, input) => {
					const paths = terminalPaths(input);
					return paths === null || paths.paths.length === 0
						? HIDDEN
						: terminals.insertPathsAvailability(paths);
				},
				handler: {
					// As a drop of the rows on the current terminal types their paths.
					execute: (context, input) => {
						const paths = terminalPaths(input);
						if (paths === null || paths.paths.length === 0) return STALE;
						context.markCommitted();
						return terminals.insertPaths(context, paths);
					},
				},
				// Orchbee's own, as the Explorer's and Search's.
				id: SCM_ROW_ACTION_IDS.insertPaths,
				input: CHANGES_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.insertPaths],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: CHANGES_EXECUTION,
				getAvailability: (_context, { changes }) =>
					shownWhen(
						session.capabilities.has('files-edit') &&
							changes.some(({ group }) => group === 'workingTree'),
					),
				handler: {
					execute: (context, { changes }) =>
						ignore(context, currentChanges(changes, 'workingTree')),
				},
				// VS Code parity: git.ignore.
				id: SCM_ROW_ACTION_IDS.ignore,
				input: CHANGES_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.ignore],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_VIEW_CATEGORY,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: ({ group, repository }: ScmGroupInput) => `${repository}\0${group}`,
					mode: 'foreground',
				},
				getAvailability: () => shownWhen(model.state.view.mode === 'tree'),
				handler: {
					execute: (context, { group, repository }) => {
						context.markCommitted();
						model.collapseGroup(repository, group);
						return COMPLETED;
					},
				},
				// VS Code parity: workbench.scm.action.collapseAll.
				id: SCM_ROW_ACTION_IDS.collapseAll,
				input: GROUP_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.collapseAll],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: REPOSITORIES_EXECUTION,
				getAvailability: (_context, { repositories }) =>
					shownWhen(repositories.some((repository) => displayed().includes(repository))),
				handler: {
					execute: (context, { repositories }) => {
						const shown = displayed();
						const closing = repositories.filter((repository) => shown.includes(repository));
						if (closing.length === 0) return UNCHANGED;
						context.markCommitted();
						model.close(closing);
						return COMPLETED;
					},
				},
				// VS Code parity: git.close.
				id: SCM_ROW_ACTION_IDS.closeRepository,
				input: REPOSITORIES_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.closeRepository],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: REPOSITORIES_EXECUTION,
				getAvailability: (_context, { repositories }) =>
					shownWhen(displayed().some((repository) => !repositories.includes(repository))),
				handler: {
					execute: (context, { repositories }) => {
						const closing = displayed().filter((repository) => !repositories.includes(repository));
						if (closing.length === 0) return UNCHANGED;
						context.markCommitted();
						model.close(closing);
						return COMPLETED;
					},
				},
				// VS Code parity: git.closeOtherRepositories.
				id: SCM_ROW_ACTION_IDS.closeOtherRepositories,
				input: REPOSITORIES_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.closeOtherRepositories],
			}),
		),
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				// One run opens all its Tabs before the next one starts.
				execution: {
					concurrency: 'serialize',
					concurrencyKey: () => 'source-control-terminal-tabs',
					mode: 'foreground',
				},
				getAvailability: (_context, { repositories }) =>
					shownWhen(repositories.some((repository) => displayed().includes(repository))),
				handler: {
					// Each Tab is selected with the keys as New Tab selects one, so the last one keeps them.
					execute: async (context, { repositories }) => {
						const shown = displayed();
						const opening = repositories.filter((repository) => shown.includes(repository));
						if (opening.length === 0) return UNCHANGED;
						context.markCommitted();
						for (const cwd of opening) {
							const tab = { cwd, workspaceId: session.workspaceId };
							const result = await terminals.openTab(context, tab);
							if (result.kind !== 'completed' && result.kind !== 'unchanged') return result;
						}
						return COMPLETED;
					},
				},
				// VS Code parity: scm.openInIntegratedTerminal.
				id: SCM_ROW_ACTION_IDS.openInTerminal,
				input: REPOSITORIES_INPUT,
				title: SCM_ROW_ACTION_TITLES[SCM_ROW_ACTION_IDS.openInTerminal],
			}),
		),
	];
	return {
		dispose: () => {
			registered = false;
			for (const registration of registrations) registration.dispose();
		},
	};
}

/** The row Actions in one catalog of a runtime: what registers them in a scope and what runs them. */
interface ScmRowActions {
	readonly commands: ScmRowCommands;
	register(options: ScmRowActionsOptions): ActionDisposable;
}

/**
 * The Actions behind the rows' inline buttons and context menus: VS Code's Stage, Unstage and
 * Discard Changes for files, their All variants for a group, View Changes and View Staged Changes,
 * Open File (HEAD), Add to .gitignore, Reveal in File Explorer and Reveal in Explorer View, Collapse
 * All in tree view, and Close Repository with Close Other Repositories; and Orchbee's Insert Path
 * into Terminal.
 * Discarding asks VS Code's question first; its untracked files go to the trash of the machine
 * holding them, and those the trash refuses are offered for permanent deletion, as VS Code Git
 * offers. Each Action runs on the changes as they stand when it runs, and a question runs only on
 * the changes it asked about. Opening a change, its file or its group runs the file overlay's open
 * Action.
 */
export function scmRowActions(runtime: ActionRuntime, scope: ActionScope): ScmRowActions {
	const typed = createTypedActionRuntime<ScmRowActionCatalog>(runtime);
	let shown: ScmRowActionsOptions | null = null;
	const opening: ScmFileOpening = { runtime, shown: () => shown };
	return {
		commands: rowCommands(typed, opening, scope),
		register: (options) => {
			const registration = registerRowActions(typed, runtime, scope, options);
			shown = options;
			return {
				dispose: () => {
					if (shown === options) shown = null;
					registration.dispose();
				},
			};
		},
	};
}
