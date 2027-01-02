import {
	defineAction,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';
import type { WorkbenchAgentStartProvider } from '@orchbee/workbench-client-protocol';

import { workbenchRepositoryAddition } from '../model/workbenchRepositoryAddition';
import { workbenchWorktreeFailureDescriptor } from '../model/workbench-worktree-failure';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchWorktreeDefaultsKeeper } from '../model/createWorkbenchWorktreeDefaultsKeeper';
import type { WorkbenchPanelTerminal } from '../types/workbench-focused-panel';
import type { WorkbenchLeaveWorkspaces } from '../types/workbench-leave-workspaces';
import type { WorkbenchWorktreeFormRequest } from '../types/workbench-worktree-form';
import type {
	WorkbenchWorktreeRemovalAnswer,
	WorkbenchWorktreeRemovalRequest,
} from '../types/workbench-worktree-removal';
import type {
	WorkbenchBranchOpening,
	WorkbenchWorktreeCommand,
	WorkbenchWorktreeOutcome,
	WorkbenchWorktreeRemoval,
	WorkbenchWorktrees,
} from '../types/workbench-worktrees';
import { resolveFocusedPanel } from '../utils/resolveFocusedPanel';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	workbenchAgentStartOption,
	workbenchBranchInput,
	workbenchLeftWorktreesInput,
	workbenchWorkspaceInput,
	workbenchWorktreeCreationInput,
	workbenchWorktreeRemovalInput,
	workbenchWorktreeResumeInput,
} from './workbench-action-ids';

interface RegisterWorkbenchWorktreeActionsOptions {
	/** Begins waiting for a Workspace, which the person goes to unless they have moved on meanwhile. */
	readonly beginWorkspaceActivation: () => (workspaceId: string) => void;
	/** Goes to a Workspace that is there already. */
	readonly goToWorkspace: (workspaceId: string) => void;
	/** Saves what the form was asked to keep for its repositories. */
	readonly keepWorktreeDefaults: WorkbenchWorktreeDefaultsKeeper;
	/** Asks about what closing these Workspaces would lose, and answers whether to close them. */
	readonly leaveWorkspaces?: WorkbenchLeaveWorkspaces | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	/** Asks for the new branch's name and its repositories before anything is created. */
	readonly requestWorktreeForm: WorkbenchWorktreeFormRequest;
	/** Asks before worktrees are removed, with what the removal would discard. */
	readonly requestWorktreeRemoval: WorkbenchWorktreeRemovalRequest;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	readonly worktrees: WorkbenchWorktrees;
}

/** Where a command comes from: a Workspace, one of its Panels, or a folder read in place of both. */
interface Place {
	/** The Agent that the new Workspace's first terminal runs first. */
	readonly agentStart?: WorkbenchAgentStartProvider | undefined;
	readonly directory?: string | undefined;
	readonly panel?: WorkbenchPanelTerminal | undefined;
	readonly workspaceId: string;
}

/** Worktrees the person is asked about before they are deleted. */
interface Removed extends Pick<WorkbenchWorktreeRemoval, 'branch' | 'members' | 'path'> {
	/** Null where their Workspace is closed already. */
	readonly terminalCount: number | null;
	/** That Workspace's name. */
	readonly workspace: string;
	/** Null where no Workspace has them any more. */
	readonly workspaceId: string | null;
}

/** What the person confirmed, as both commands that delete worktrees take it. */
type Removal = Omit<Extract<WorkbenchWorktreeCommand, { readonly kind: 'delete' }>, 'kind'>;

type WorktreeFailure = Extract<WorkbenchWorktreeOutcome, { readonly kind: 'failed' | 'unknown' }>;

function failedResult(outcome: WorktreeFailure) {
	return {
		failure: { code: outcome.kind === 'failed' ? outcome.cause : 'outcome-unknown' },
		kind: 'failed' as const,
	};
}

function actionResult(outcome: WorkbenchWorktreeOutcome): ActionResult<void> {
	return outcome.kind === 'opened' || outcome.kind === 'removed'
		? { kind: 'completed' }
		: failedResult(outcome);
}

/** Whether what the person entered in the form is what the Session refused, so they can change it. */
function refusesDraft(
	outcome: WorkbenchWorktreeOutcome,
): outcome is Extract<WorkbenchWorktreeOutcome, { readonly kind: 'failed' }> {
	return (
		outcome.kind === 'failed' &&
		(outcome.gitReason !== undefined ||
			outcome.cause === 'branch-checked-out' ||
			outcome.cause === 'folder-taken')
	);
}

/**
 * The commands that open a branch with its own files, in one repository or several, and remove them;
 * the TUI's `Ctrl+B W` and `Ctrl+B O` as Search's commands from the focused Panel. The authority owns
 * Git and the operation, and its notices report progress and outcomes; these Actions own the person's
 * decisions, and what opens becomes where they are. A new branch creates nothing until the person
 * submits the form, which comes back with what they entered where the Session refuses it, and what it
 * was asked to keep is saved once Git took it, so that no mistyped base stops the next one. Removal
 * asks first, with the uncommitted files it would delete and whether to delete the branches too; when
 * Git refuses for changes the question did not show, it asks again whether to remove anyway. A removal
 * that stops reports its cause, and Close and Remove Worktree… then asks again and continues it.
 */
export function registerWorkbenchWorktreeActions({
	beginWorkspaceActivation,
	goToWorkspace,
	keepWorktreeDefaults,
	leaveWorkspaces,
	projectWorkspaceRuntime,
	requestWorktreeForm,
	requestWorktreeRemoval,
	scope,
	typedRuntime,
	worktrees,
}: RegisterWorkbenchWorktreeActionsOptions): readonly ActionDisposable[] {
	const category = { id: 'projects', title: workbenchMessages.actionCategoryProjects };
	/** Git can write a checkout for minutes, so further ones do not wait for it. */
	const creationExecution = {
		concurrency: 'parallel' as const,
		concurrencyKey: () => 'worktree-creation',
		mode: 'foreground' as const,
	};
	const workspaceOf = (workspaceId: string) =>
		projectWorkspaceRuntime
			.getSnapshot()
			.workspaces.find((workspace) => workspace.id === workspaceId);
	const workspaceAvailability = (input: { readonly workspaceId: string }) =>
		workspaceOf(input.workspaceId) === undefined
			? { kind: 'disabled' as const }
			: { kind: 'enabled' as const };
	/** Search offers the focused Panel's commands only while a Panel is focused. */
	const focusedPanelAvailability = () =>
		resolveFocusedPanel(projectWorkspaceRuntime) === null
			? { kind: 'disabled' as const }
			: { kind: 'enabled' as const };
	const send = (context: ActionExecutionContext, command: WorkbenchWorktreeCommand) => {
		// The Server owns an operation from the moment it is asked to start one.
		context.markCommitted();
		return worktrees.run(command);
	};
	const open = async (
		context: ActionExecutionContext,
		opening: WorkbenchBranchOpening,
		{ agentStart, directory, panel, workspaceId }: Place,
		enter: (workspaceId: string) => void,
	): Promise<WorkbenchWorktreeOutcome> => {
		let outcome: WorkbenchWorktreeOutcome;
		switch (opening.kind) {
			case 'enter':
				goToWorkspace(opening.workspaceId);
				return { kind: 'opened', workspaceId: opening.workspaceId };
			case 'open':
				outcome = await send(context, { ...opening, directory, panel, workspaceId });
				break;
			case 'create':
				outcome = await send(context, { ...opening, agentStart, workspaceId });
		}
		if (outcome.kind === 'opened') enter(outcome.workspaceId);
		return outcome;
	};
	/** Asks with the form and opens what it names, and asks again while the Session refuses that. */
	const openFromForm = async (
		context: ActionExecutionContext,
		place: Place,
		prefill: Pick<Parameters<WorkbenchWorktreeFormRequest>[0], 'adds' | 'name'> = {},
	): Promise<ActionResult<void>> => {
		const { directory, panel, workspaceId } = place;
		const { projects } = projectWorkspaceRuntime.getSnapshot();
		const projectId = workspaceOf(workspaceId)?.projectId ?? null;
		const enter = beginWorkspaceActivation();
		let refused: Pick<Parameters<WorkbenchWorktreeFormRequest>[0], 'draft' | 'refusal'> = {};
		for (;;) {
			const answer = await requestWorktreeForm(
				{
					...prefill,
					...refused,
					// A Panel's terminal may have moved since it was last read, so Git says where it is now.
					known:
						panel === undefined && directory === undefined ? worktrees.known(workspaceId) : null,
					project: projects.find(({ id }) => id === projectId)?.name ?? null,
					read: worktrees.discover(workspaceId, panel, directory),
				},
				context.signal,
			);
			if (answer === null) {
				return refused.refusal === undefined
					? { kind: 'cancelled' }
					: failedResult(refused.refusal);
			}
			// The Workspace may have closed while the form was open.
			if (workspaceOf(workspaceId) === undefined) {
				return { kind: 'blocked', code: 'workspace-unavailable' };
			}
			const outcome = await open(context, answer.opening, place, enter);
			if (refusesDraft(outcome)) {
				refused = { draft: answer.draft, refusal: outcome };
				continue;
			}
			if (outcome.kind === 'opened' && answer.defaults.length > 0) {
				keepWorktreeDefaults(answer.defaults);
			}
			return actionResult(outcome);
		}
	};
	/** Asks what goes, then runs `remove`, and asks again where Git refused for uncommitted files. */
	const askAndRemove = async (
		context: ActionExecutionContext,
		{ branch, members, path, terminalCount, workspace, workspaceId }: Removed,
		/** `again` for an answer after Git refused; null where the person keeps the Workspace open. */
		remove: (removal: Removal, again: boolean) => Promise<WorkbenchWorktreeOutcome | null>,
	): Promise<ActionResult<void>> => {
		const factsOf = (checkout: string) => worktrees.removalFacts(workspaceId, checkout);
		let refused: WorkbenchWorktreeRemovalAnswer | undefined;
		for (;;) {
			const answer = await requestWorktreeRemoval(
				{
					parts:
						members === undefined
							? [
									{
										branch,
										facts:
											workspaceId === null ? factsOf(path) : worktrees.removalFacts(workspaceId),
										name: null,
										path,
									},
								]
							: members.map((member) => ({ ...member, facts: factsOf(member.path) })),
					path,
					refused,
					terminalCount,
					workspace,
				},
				context.signal,
			);
			if (answer === null) return { kind: 'cancelled' };
			const outcome = await remove(
				{
					...(members === undefined
						? { deleteBranch: answer.deleteBranches.get(path) }
						: {
								members: members.map((member) => ({
									deleteBranch: answer.deleteBranches.get(member.path),
									path: member.path,
								})),
							}),
					force: answer.force,
					path,
				},
				refused !== undefined,
			);
			if (outcome === null) return { kind: 'cancelled' };
			// Git checks for changes before anything closes, so the person can still keep them.
			if (outcome.kind !== 'failed' || outcome.cause !== 'dirty' || answer.force) {
				return actionResult(outcome);
			}
			refused = answer;
		}
	};

	return [
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: creationExecution,
				getAvailability: (_context, input) => workspaceAvailability(input),
				handler: { execute: (context, input) => openFromForm(context, input) },
				id: WORKBENCH_ACTION_IDS.createWorktree,
				input: workbenchWorktreeCreationInput,
				title: workbenchMessages.branchNew,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: creationExecution,
				getAvailability: focusedPanelAvailability,
				handler: {
					execute: async (context, input) => {
						// The form acts on the Panel that was focused when it opened, as the TUI's form does.
						const focused = resolveFocusedPanel(projectWorkspaceRuntime);
						if (focused === null) return { kind: 'blocked', code: 'focused-panel-unavailable' };
						const { panelId, presentationId, workspaceId } = focused;
						const agentStart = input?.agentStart;
						return openFromForm(
							context,
							{ agentStart, panel: { panelId, presentationId }, workspaceId },
							// Start Agent proposes a name for its Agent's branch.
							agentStart === undefined ? {} : { name: `agent/${agentStart}` },
						);
					},
				},
				id: WORKBENCH_ACTION_IDS.createFocusedPanelWorktree,
				input: workbenchAgentStartOption,
				title: workbenchMessages.branchNew,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: ({ opening }) => JSON.stringify(opening),
					mode: 'foreground',
				},
				getAvailability: (_context, input) => workspaceAvailability(input),
				// Search picks the branch from those in reach of the focused Panel.
				getDiscoveryAvailability: focusedPanelAvailability,
				handler: {
					execute: async (context, { opening, ...place }) =>
						actionResult(await open(context, opening, place, beginWorkspaceActivation())),
				},
				id: WORKBENCH_ACTION_IDS.openBranch,
				input: workbenchBranchInput,
				title: workbenchMessages.branchOpen,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: creationExecution,
				getAvailability: (_context, input) => workspaceAvailability(input),
				handler: {
					execute: async (context, { workspaceId }) => {
						const workspace = workspaceOf(workspaceId);
						if (workspace === undefined) return { kind: 'blocked', code: 'workspace-unavailable' };
						let survey = worktrees.known(workspaceId);
						if (survey === null) {
							const read = await worktrees.discover(workspaceId);
							survey = read.kind === 'discovered' ? read.discovery.survey : null;
						}
						const adds = survey === null ? null : workbenchRepositoryAddition(workspace, survey);
						return adds === null
							? { kind: 'blocked', code: 'no-folder-for-repositories' }
							: openFromForm(context, { workspaceId }, { adds });
					},
				},
				id: WORKBENCH_ACTION_IDS.addWorkspaceRepository,
				input: workbenchWorkspaceInput,
				title: workbenchMessages.workspaceAddRepository,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: (input) => input.workspaceId,
					mode: 'foreground',
				},
				getAvailability: (_context, input) => workspaceAvailability(input),
				handler: {
					execute: (context, { directory, removal, workspaceId }) =>
						askAndRemove(
							context,
							{ ...removal, workspace: workspaceOf(workspaceId)?.name ?? '', workspaceId },
							async (removed, again) => {
								// The removal closes its Workspace; asking again only names the changes.
								const leaves =
									again || leaveWorkspaces === undefined || (await leaveWorkspaces([workspaceId]));
								return leaves
									? send(context, { ...removed, directory, kind: 'remove', workspaceId })
									: null;
							},
						),
				},
				id: WORKBENCH_ACTION_IDS.removeWorktree,
				input: workbenchWorktreeRemovalInput,
				title: workbenchMessages.worktreeRemove,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: ({ path }) => path,
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context, left) =>
						askAndRemove(
							context,
							{ ...left, terminalCount: null, workspace: left.name, workspaceId: null },
							(removed) => send(context, { ...removed, kind: 'delete' }),
						),
				},
				id: WORKBENCH_ACTION_IDS.deleteLeftWorktrees,
				input: workbenchLeftWorktreesInput,
				title: workbenchMessages.worktreesLeftDelete,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				// The removal's own question, with the cause it stopped at in place of the plan.
				confirmation: (input) => ({
					cancelLabel: workbenchMessages.panelCancel,
					confirmLabel: workbenchMessages.worktreeRemoveConfirm,
					// Remove holds the focus, so Enter removes, as the TUI's confirmation does.
					defaultAnswer: 'confirm',
					description: workbenchWorktreeFailureDescriptor('remove', input.cause),
					risk: 'destructive',
					title: workbenchMessages.worktreeRemove,
				}),
				execution: {
					// A removal that stops again is asked about again only from the menu.
					concurrency: 'serialize',
					concurrencyKey: (input) => input.operationId,
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: async (context, input) =>
						actionResult(
							await send(context, {
								kind: 'resume',
								operationId: input.operationId,
								workspaceId: input.workspaceId,
							}),
						),
				},
				id: WORKBENCH_ACTION_IDS.resumeWorktreeRemoval,
				input: workbenchWorktreeResumeInput,
				title: workbenchMessages.worktreeRemove,
			}),
		),
	];
}
