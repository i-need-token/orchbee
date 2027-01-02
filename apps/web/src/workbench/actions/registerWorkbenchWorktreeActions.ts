import {
	defineAction,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';

import { workbenchWorktreeFailureDescriptor } from '../model/workbench-worktree-failure';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchWorktreeDefaultsKeeper } from '../model/createWorkbenchWorktreeDefaultsKeeper';
import type { WorkbenchLeaveWorkspaces } from '../types/workbench-leave-workspaces';
import type {
	WorkbenchWorktreeFormAnswer,
	WorkbenchWorktreeFormRequest,
} from '../types/workbench-worktree-form';
import type {
	WorkbenchWorktreeRemovalAnswer,
	WorkbenchWorktreeRemovalRequest,
} from '../types/workbench-worktree-removal';
import type {
	WorkbenchWorktreeCommand,
	WorkbenchWorktreeOutcome,
	WorkbenchWorktrees,
} from '../types/workbench-worktrees';
import { resolveFocusedPanel } from '../utils/resolveFocusedPanel';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchWorktreeOpening,
	workbenchAgentStartOption,
	workbenchFocusedPanelWorktreeCheckoutInput,
	workbenchWorktreeCheckoutInput,
	workbenchWorktreeCreationInput,
	workbenchWorktreeRemovalInput,
	workbenchWorktreeResumeInput,
} from './workbench-action-ids';

interface RegisterWorkbenchWorktreeActionsOptions {
	/** Saves what the form was asked to keep for its repository. */
	readonly keepWorktreeDefaults: WorkbenchWorktreeDefaultsKeeper;
	/** Asks about what closing these Workspaces would lose, and answers whether to close them. */
	readonly leaveWorkspaces?: WorkbenchLeaveWorkspaces | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	/** Asks for the new Worktree's branch and base before anything is created. */
	readonly requestWorktreeForm: WorkbenchWorktreeFormRequest;
	/** Asks before a Worktree is removed, with what the removal would discard. */
	readonly requestWorktreeRemoval: WorkbenchWorktreeRemovalRequest;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** The localized default Workspace label with this ordinal. */
	readonly worktreeLabel: (ordinal: number) => string;
	readonly worktrees: WorkbenchWorktrees;
}

type WorktreeFailure = Extract<WorkbenchWorktreeOutcome, { readonly kind: 'failed' | 'unknown' }>;

function failedResult(outcome: WorktreeFailure) {
	return {
		failure: { code: outcome.kind === 'failed' ? outcome.cause : 'outcome-unknown' },
		kind: 'failed' as const,
	};
}

function openingResult(outcome: WorkbenchWorktreeOutcome): ActionResult<WorkbenchWorktreeOpening> {
	switch (outcome.kind) {
		case 'opened':
			return { kind: 'completed', value: { workspaceId: outcome.workspaceId } };
		case 'removed':
			return { kind: 'completed' };
		case 'failed':
		case 'unknown':
			return failedResult(outcome);
	}
}

/**
 * The Workspace menu's Worktree commands, and the TUI's `Ctrl+B W` and `Ctrl+B O` as Search's
 * commands from the focused Panel. The authority owns Git and the operation, and its notices report
 * progress and outcomes; these Actions own the person's decisions. New Worktree creates nothing
 * until the person submits the form with any overrides, and what it was asked to keep for its
 * repository is saved once Git took it, so that no mistyped base stops the next one. Removal asks
 * first, with the uncommitted files it would delete and whether to delete the branch too; when Git
 * refuses for changes the question did not show, it asks again whether to remove anyway. A removal
 * that stops reports its cause, and Close and Remove Worktree… then asks again and continues it.
 */
export function registerWorkbenchWorktreeActions({
	keepWorktreeDefaults,
	leaveWorkspaces,
	projectWorkspaceRuntime,
	requestWorktreeForm,
	requestWorktreeRemoval,
	scope,
	typedRuntime,
	worktreeLabel,
	worktrees,
}: RegisterWorkbenchWorktreeActionsOptions): readonly ActionDisposable[] {
	const category = { id: 'projects', title: workbenchMessages.actionCategoryProjects };
	/** Git can write a checkout for minutes, so further ones do not wait for it. */
	const creationExecution = {
		concurrency: 'parallel' as const,
		concurrencyKey: () => 'worktree-creation',
		mode: 'foreground' as const,
	};
	const openingExecution = {
		concurrency: 'reject-duplicate' as const,
		concurrencyKey: (input: { readonly path: string }) => input.path,
		mode: 'foreground' as const,
	};
	const workspaceName = (workspaceId: string) =>
		projectWorkspaceRuntime
			.getSnapshot()
			.workspaces.find((workspace) => workspace.id === workspaceId)?.name;
	const workspaceAvailability = (input: { readonly workspaceId: string }) =>
		workspaceName(input.workspaceId) === undefined
			? { kind: 'disabled' as const }
			: { kind: 'enabled' as const };
	/** Search offers the focused Panel's commands only while a Panel is focused. */
	const focusedPanelAvailability = () =>
		resolveFocusedPanel(projectWorkspaceRuntime) === null
			? {
					kind: 'disabled' as const,
				}
			: { kind: 'enabled' as const };
	const send = (context: ActionExecutionContext, command: WorkbenchWorktreeCommand) => {
		// The Server owns an operation from the moment it is asked to start one.
		context.markCommitted();
		return worktrees.run(command);
	};
	/** The TUI's default: the first ordinal no Workspace is named after. */
	const defaultLabel = () => {
		const names = new Set(
			projectWorkspaceRuntime.getSnapshot().workspaces.map((workspace) => workspace.name),
		);
		let ordinal = 1;
		while (names.has(worktreeLabel(ordinal))) ordinal += 1;
		return worktreeLabel(ordinal);
	};
	/**
	 * The TUI's naming rule: a blank branch is generated and the Workspace takes the first unused
	 * default name, while a typed branch names the Workspace through the Server.
	 */
	const creation = (answer: WorkbenchWorktreeFormAnswer) => ({
		...(answer.branch === null ? { label: defaultLabel() } : { branch: answer.branch }),
		...(answer.base === null ? {} : { base: answer.base }),
		...(answer.path === undefined ? {} : { path: answer.path }),
		kind: 'create' as const,
	});
	const create = async (
		context: ActionExecutionContext,
		answer: WorkbenchWorktreeFormAnswer,
		place: Omit<Extract<WorkbenchWorktreeCommand, { readonly kind: 'create' }>, 'kind'>,
	): Promise<ActionResult<WorkbenchWorktreeOpening>> => {
		const outcome = await send(context, { ...creation(answer), ...place });
		if (outcome.kind === 'opened' && answer.defaults !== undefined)
			keepWorktreeDefaults(answer.defaults);
		return openingResult(outcome);
	};
	/** A removal that stops reports its cause; Close and Remove Worktree… again continues it. */
	const removalResult = (outcome: WorkbenchWorktreeOutcome): ActionResult<void> =>
		outcome.kind === 'opened' || outcome.kind === 'removed'
			? { kind: 'completed' }
			: failedResult(outcome);

	return [
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: creationExecution,
				getAvailability: (_context, input) => workspaceAvailability(input),
				handler: {
					execute: async (context, input) => {
						const answer = await requestWorktreeForm(
							{
								branch: '',
								repository: worktrees.locate(input.workspaceId, undefined, input.directory),
							},
							context.signal,
						);
						if (answer === null) return { kind: 'cancelled' };
						// The Workspace may have closed while the form was open.
						if (workspaceName(input.workspaceId) === undefined) {
							return { kind: 'blocked', code: 'workspace-unavailable' };
						}
						return create(context, answer, input);
					},
				},
				id: WORKBENCH_ACTION_IDS.createWorktree,
				input: workbenchWorktreeCreationInput,
				title: workbenchMessages.worktreeNew,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: openingExecution,
				getAvailability: (_context, input) => workspaceAvailability(input),
				handler: {
					execute: async (context, input) =>
						openingResult(await send(context, { kind: 'open', ...input })),
				},
				id: WORKBENCH_ACTION_IDS.openWorktree,
				input: workbenchWorktreeCheckoutInput,
				title: workbenchMessages.worktreeOpen,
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
						const agentStart = input?.agentStart;
						// Start Agent proposes a branch for its Agent, which stays editable.
						const panel = { panelId: focused.panelId, presentationId: focused.presentationId };
						const answer = await requestWorktreeForm(
							{
								branch: agentStart === undefined ? '' : `agent/${agentStart}`,
								repository: worktrees.locate(focused.workspaceId, panel),
							},
							context.signal,
						);
						if (answer === null) return { kind: 'cancelled' };
						// Git's answer is unknown until the authority reads where the Panel stands.
						return create(context, answer, {
							...(agentStart === undefined ? {} : { agentStart }),
							panel,
							workspaceId: focused.workspaceId,
						});
					},
				},
				id: WORKBENCH_ACTION_IDS.createFocusedPanelWorktree,
				input: workbenchAgentStartOption,
				title: workbenchMessages.worktreeNew,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: openingExecution,
				getAvailability: (_context, input) => workspaceAvailability(input),
				// Search picks the checkout from what Git listed where the focused Panel stands.
				getDiscoveryAvailability: focusedPanelAvailability,
				handler: {
					execute: async (context, input) =>
						openingResult(
							await send(context, {
								kind: 'open',
								panel: { panelId: input.panelId, presentationId: input.presentationId },
								path: input.path,
								workspaceId: input.workspaceId,
							}),
						),
				},
				id: WORKBENCH_ACTION_IDS.openFocusedPanelWorktree,
				input: workbenchFocusedPanelWorktreeCheckoutInput,
				title: workbenchMessages.worktreeOpen,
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
					execute: async (context, input) => {
						const { directory, path, workspaceId } = input;
						let previous: WorkbenchWorktreeRemovalAnswer | null = null;
						for (;;) {
							const answer = await requestWorktreeRemoval(
								{
									branch: input.branch,
									...(previous === null ? {} : { deleteBranch: previous.deleteBranch !== null }),
									facts: worktrees.removalFacts(workspaceId),
									path,
									refusedForChanges: previous !== null,
									terminalCount: input.terminalCount,
									workspace: workspaceName(workspaceId) ?? '',
								},
								context.signal,
							);
							if (answer === null) return { kind: 'cancelled' };
							// The removal closes its Workspace; asking again only names the changes.
							if (previous === null) {
								const left =
									leaveWorkspaces === undefined || (await leaveWorkspaces([workspaceId]));
								if (!left) return { kind: 'cancelled' };
							}
							const outcome = await send(context, {
								...(answer.deleteBranch === null ? {} : { deleteBranch: answer.deleteBranch }),
								directory,
								force: answer.force,
								kind: 'remove',
								path,
								workspaceId,
							});
							// Git checks for changes before anything closes, so the person can still keep them.
							if (outcome.kind !== 'failed' || outcome.cause !== 'dirty' || answer.force) {
								return removalResult(outcome);
							}
							previous = answer;
						}
					},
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
				// The removal's own question, with the cause it stopped at in place of the plan.
				confirmation: (input) => ({
					cancelLabel: workbenchMessages.panelCancel,
					confirmLabel: workbenchMessages.worktreeRemoveConfirm,
					// Remove holds the focus, so Enter removes, as the TUI's confirmation does.
					defaultAnswer: 'confirm',
					description: workbenchWorktreeFailureDescriptor('remove', input.cause),
					risk: 'destructive',
					title: workbenchMessages.worktreeRemoveTitle,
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
						removalResult(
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
