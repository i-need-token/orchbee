import {
	defineAction,
	noActionInput,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';

import { sameSidebarScope, type ProjectWorkspaceEvent } from '../../project-workspace';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import { matchesWorkbenchProjectCreation } from '../model/matchesWorkbenchProjectCreation';
import { workbenchActiveLocationsEqual } from '../model/workbench-terminal-location-activation';
import type {
	WorkbenchAuthority,
	WorkbenchAuthorityClosure,
	WorkbenchAuthorityCreation,
	WorkbenchAuthorityNavigationChange,
} from '../types/workbench-authority';
import type { WorkbenchFocusRouting } from '../types/workbench-focus-routing';
import type { WorkbenchNavigationPort } from '../types/workbench-host-actions';
import type { WorkbenchLeaveWorkspaces } from '../types/workbench-leave-workspaces';
import type { WorkbenchProjectCreationReceipt } from '../types/workbench-project-folder-acquisition';
import {
	newWorkspaceSource,
	projectWorkSource,
	type NewWorkspaceSource,
} from '../utils/new-workspace-source';
import { resolveFocusedPanel } from '../utils/resolveFocusedPanel';
import { closeReturningToTerminal } from './closeReturningToTerminal';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	workbenchProjectCreateInput,
	type WorkbenchProjectInput,
	workbenchProjectInput,
	workbenchSidebarScopeInput,
	workbenchProjectRenameInput,
	workbenchProjectReorderInput,
	type WorkbenchWorkspaceInput,
	workbenchWorkspaceCreateInput,
	workbenchWorkspaceInput,
	workbenchWorkspaceActivationInput,
	workbenchWorkspaceReorderInput,
	workbenchWorkspaceUpdateInput,
	workbenchWorkspaceProjectInput,
	workbenchWorkspaceProjectCreateInput,
} from './workbench-action-ids';

interface RegisterWorkbenchProjectWorkspaceActionsOptions {
	/** Decides the shared Workbench structure. */
	readonly authority: WorkbenchAuthority;
	readonly beginTerminalHandover?: WorkbenchFocusRouting['beginTerminalHandover'] | undefined;
	/** Asks about what closing these Workspaces would lose, and answers whether to close them. */
	readonly leaveWorkspaces?: WorkbenchLeaveWorkspaces | undefined;
	readonly navigation?: WorkbenchNavigationPort | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** Called as a Workspace is about to close; what it returns is called once it has closed. */
	readonly workspaceClosing?: ((workspaceId: string) => () => void) | undefined;
}

function resultFor(transition: ReturnType<WorkbenchProjectWorkspaceRuntime['transition']>) {
	if (transition.outcome === 'rejected') {
		return {
			code: transition.rejection ?? 'project-workspace-transition-rejected',
			kind: 'blocked' as const,
		};
	}
	if (transition.outcome === 'unchanged') return { kind: 'unchanged' as const };
	return { kind: 'completed' as const };
}

function transitionWithCommit(
	context: ActionExecutionContext,
	runtime: WorkbenchProjectWorkspaceRuntime,
	event: ProjectWorkspaceEvent,
) {
	return runtime.transition(event, context.markCommitted);
}

const PROJECT_MISSING = {
	kind: 'disabled',
} as const;
const WORKSPACE_MISSING = {
	kind: 'disabled',
} as const;
const DESTINATION_MISSING = {
	kind: 'disabled',
} as const;
const CANCELLED = { kind: 'cancelled' } as const;

function withoutReceipt(result: ActionResult<WorkbenchProjectCreationReceipt>): ActionResult<void> {
	return result.kind === 'completed' || result.kind === 'unchanged'
		? { kind: result.kind }
		: result;
}

export function registerWorkbenchProjectWorkspaceActions({
	authority,
	beginTerminalHandover,
	leaveWorkspaces,
	navigation,
	projectWorkspaceRuntime,
	scope,
	typedRuntime,
	workspaceClosing,
}: RegisterWorkbenchProjectWorkspaceActionsOptions): readonly ActionDisposable[] {
	const categoryProjects = {
		id: 'projects',
		title: workbenchMessages.actionCategoryProjects,
	};
	const projectFor = (projectId: string) =>
		projectWorkspaceRuntime.getSnapshot().projects.find((project) => project.id === projectId);
	const workspaceFor = (input: WorkbenchWorkspaceInput) =>
		projectWorkspaceRuntime
			.getSnapshot()
			.workspaces.find((workspace) => workspace.id === input.workspaceId);
	/** Where a Workspace made at once starts: beside the one named, in the Project named, or by the key's rule. */
	const sourceOfNewWorkspace = (
		input: { readonly besideWorkspaceId: string } | { readonly inProjectId: string } | void,
	): NewWorkspaceSource => {
		const state = projectWorkspaceRuntime.getSnapshot();
		if (input === undefined) return newWorkspaceSource(state);
		return 'inProjectId' in input
			? { projectId: input.inProjectId, workspaceId: projectWorkSource(state, input.inProjectId) }
			: {
					projectId: workspaceFor({ workspaceId: input.besideWorkspaceId })?.projectId ?? null,
					workspaceId: input.besideWorkspaceId,
				};
	};
	const projectExecution = {
		concurrency: 'serialize' as const,
		concurrencyKey: (input: WorkbenchProjectInput) => input.projectId,
		mode: 'foreground' as const,
	};
	const commit = (context: ActionExecutionContext, change: WorkbenchAuthorityNavigationChange) =>
		authority.change(context, change);
	const enterWorkspace = (context: ActionExecutionContext, workspaceId: string) =>
		navigation === undefined
			? resultFor(
					transitionWithCommit(context, projectWorkspaceRuntime, {
						type: 'workspace-activated',
						workspaceId,
					}),
				)
			: navigation.navigate(context, { kind: 'workspace', workspaceId });
	const createAndEnter = async (
		context: ActionExecutionContext,
		creation: WorkbenchAuthorityCreation,
	): Promise<ActionResult<WorkbenchProjectCreationReceipt>> => {
		const origin = projectWorkspaceRuntime.getSnapshot().activeLocation;
		const handover = beginTerminalHandover?.();
		let entered: ActionResult<unknown> | null = null;
		const created = await authority.create(context, creation);
		if (created.kind !== 'completed' || created.value === undefined) return created;
		// Late completion never takes someone from where they have since gone, or from what they did next.
		if (
			context.signal.aborted ||
			handover?.held() === false ||
			workspaceFor(created.value) === undefined
		) {
			return created;
		}
		if (
			workbenchActiveLocationsEqual(origin, projectWorkspaceRuntime.getSnapshot().activeLocation)
		) {
			entered = await enterWorkspace(context, created.value.workspaceId);
		}
		// The first Workspace has already replaced the empty location, so this asks what is shown now.
		const location = projectWorkspaceRuntime.getSnapshot().activeLocation;
		if (location.kind === 'workspace' && location.workspaceId === created.value.workspaceId) {
			handover?.complete();
		}
		// The Workspace exists even when entering it is refused, and that refusal is what the person must hear.
		if (entered !== null && (entered.kind === 'blocked' || entered.kind === 'failed'))
			return entered;
		return created;
	};
	/** What closed was what the person acted from, so the keyboard goes to the terminal still shown. */
	const closeAndReturnToTerminal = (
		context: ActionExecutionContext,
		closure: WorkbenchAuthorityClosure,
	): Promise<ActionResult<void>> =>
		closeReturningToTerminal(authority, context, closure, { handover: beginTerminalHandover?.() });
	const closeWorkspace = async (
		context: ActionExecutionContext,
		closure: Extract<WorkbenchAuthorityClosure, { readonly workspaceId: string }>,
	): Promise<ActionResult<void>> => {
		const closed = workspaceClosing?.(closure.workspaceId);
		const result = await closeAndReturnToTerminal(context, closure);
		if (result.kind === 'completed') closed?.();
		return result;
	};
	// Asked before the close begins, so the question's own keys do not count against the keyboard's
	// return to the terminal.
	const mayLeave = async (workspaceIds: readonly string[]): Promise<boolean> =>
		leaveWorkspaces === undefined || (await leaveWorkspaces(workspaceIds));
	const workspaceCloseConfirmation = (input: WorkbenchWorkspaceInput) => ({
		cancelLabel: workbenchMessages.panelCancel,
		confirmLabel: workbenchMessages.panelClose,
		defaultAnswer: 'confirm' as const,
		description: {
			...workbenchMessages.workspaceDeleteDescription,
			values: { name: workspaceFor(input)?.name ?? '' },
		},
		risk: 'destructive' as const,
		title: workbenchMessages.workspaceDeleteTitle,
	});

	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: () => 'project-creation',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: async (context, { name }) => {
						const created = await authority.createProject(context, name);
						if (created.kind !== 'completed' || created.value === undefined) return created;
						// The list shows what a person made: one of a single Project turns to the new one, and
						// so does one without any Workspace, whose first then lands in the new Project.
						const { projectId } = created.value;
						const { sidebarScope, workspaces } = projectWorkspaceRuntime.getSnapshot();
						if (sidebarScope.kind !== 'all' || workspaces.length === 0) {
							transitionWithCommit(context, projectWorkspaceRuntime, {
								scope: { kind: 'project', projectId },
								type: 'scope-chosen',
							});
						}
						return created;
					},
				},
				id: WORKBENCH_ACTION_IDS.createProject,
				input: workbenchProjectCreateInput,
				title: workbenchMessages.projectCreate,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				execution: {
					concurrency: 'serialize',
					// A move can leave one Project's list for another's, so every move shares one queue.
					concurrencyKey: () => 'workspace-order',
					mode: 'foreground',
				},
				getAvailability: (_context, input) => {
					// The place must exist: the destination Project, and an anchor in its list.
					const destinationMembers = projectWorkspaceRuntime
						.getSnapshot()
						.workspaces.filter((candidate) => candidate.projectId === input.projectId);
					if (workspaceFor(input) === undefined) return WORKSPACE_MISSING;
					return (input.projectId === null || projectFor(input.projectId) !== undefined) &&
						(input.beforeWorkspaceId === null ||
							destinationMembers.some((member) => member.id === input.beforeWorkspaceId))
						? { kind: 'enabled' }
						: DESTINATION_MISSING;
				},
				handler: {
					execute: (context, input) =>
						commit(context, {
							beforeWorkspaceId: input.beforeWorkspaceId,
							projectId: input.projectId,
							type: 'workspace-moved',
							workspaceId: input.workspaceId,
						}),
				},
				id: WORKBENCH_ACTION_IDS.reorderWorkspace,
				input: workbenchWorkspaceReorderInput,
				title: workbenchMessages.workspaceReorder,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: () => 'project-order',
					mode: 'foreground',
				},
				getAvailability: (_context, input) => {
					if (projectWorkspaceRuntime.getSnapshot().projects.length <= 1) {
						return { kind: 'disabled' };
					}
					if (projectFor(input.projectId) === undefined) return PROJECT_MISSING;
					return input.beforeProjectId === null || projectFor(input.beforeProjectId) !== undefined
						? { kind: 'enabled' }
						: DESTINATION_MISSING;
				},
				handler: {
					execute: (context, input) =>
						commit(context, {
							beforeProjectId: input.beforeProjectId,
							projectId: input.projectId,
							type: 'project-reordered',
						}),
				},
				id: WORKBENCH_ACTION_IDS.reorderProject,
				input: workbenchProjectReorderInput,
				title: workbenchMessages.projectReorder,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				execution: projectExecution,
				getAvailability: (_context, input) =>
					projectFor(input.projectId) === undefined
						? PROJECT_MISSING
						: {
								checked: projectWorkspaceRuntime
									.getSnapshot()
									.expandedProjectIds.includes(input.projectId),
								kind: 'enabled',
							},
				handler: {
					execute: (context, input) =>
						resultFor(
							transitionWithCommit(context, projectWorkspaceRuntime, {
								projectId: input.projectId,
								type: 'project-expansion-toggled',
							}),
						),
				},
				id: WORKBENCH_ACTION_IDS.toggleProjectExpansion,
				input: workbenchProjectInput,
				title: workbenchMessages.projectToggleExpansion,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: () => 'recents',
					mode: 'foreground',
				},
				getAvailability: () => ({
					checked: projectWorkspaceRuntime.getSnapshot().recentsExpanded,
					kind: 'enabled',
				}),
				handler: {
					execute: (context) =>
						resultFor(
							transitionWithCommit(context, projectWorkspaceRuntime, {
								type: 'recents-expansion-toggled',
							}),
						),
				},
				id: WORKBENCH_ACTION_IDS.toggleRecentsExpansion,
				input: noActionInput,
				title: workbenchMessages.recentsToggleExpansion,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: () => 'sidebar-scope',
					mode: 'foreground',
				},
				getAvailability: (_context, chosen) =>
					chosen.kind === 'project' && projectFor(chosen.projectId) === undefined
						? PROJECT_MISSING
						: {
								checked: sameSidebarScope(
									projectWorkspaceRuntime.getSnapshot().sidebarScope,
									chosen,
								),
								kind: 'enabled',
							},
				handler: {
					execute: (context, chosen) =>
						resultFor(
							transitionWithCommit(context, projectWorkspaceRuntime, {
								scope: chosen,
								type: 'scope-chosen',
							}),
						),
				},
				id: WORKBENCH_ACTION_IDS.chooseSidebarScope,
				input: workbenchSidebarScopeInput,
				title: workbenchMessages.sidebarChooseScope,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: (input) => input.workspaceId,
					mode: 'foreground',
				},
				getAvailability: (_context, input) => {
					const activeLocation = projectWorkspaceRuntime.getSnapshot().activeLocation;
					if (workspaceFor(input) === undefined) return WORKSPACE_MISSING;
					return input.creationReceipt !== undefined &&
						!matchesWorkbenchProjectCreation(projectWorkspaceRuntime, input.creationReceipt)
						? { kind: 'disabled' }
						: {
								checked:
									activeLocation.kind === 'workspace' &&
									activeLocation.workspaceId === input.workspaceId,
								kind: 'enabled',
							};
				},
				// Search binds it to each Workspace it lists.
				getDiscoveryAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context, input) => {
						if (
							input.creationReceipt !== undefined &&
							!matchesWorkbenchProjectCreation(projectWorkspaceRuntime, input.creationReceipt)
						)
							return { code: 'project-creation-target-replaced', kind: 'blocked' };
						if (navigation === undefined)
							return resultFor(
								transitionWithCommit(context, projectWorkspaceRuntime, {
									type: 'workspace-activated',
									workspaceId: input.workspaceId,
								}),
							);
						const target = {
							kind: 'workspace' as const,

							workspaceId: input.workspaceId,
						};
						return input.creationReceipt === undefined
							? navigation.navigate(context, target)
							: navigation.navigate(context, target, input.creationReceipt);
					},
				},
				id: WORKBENCH_ACTION_IDS.activateWorkspace,
				input: workbenchWorkspaceActivationInput,
				title: workbenchMessages.workspaceActivate,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: () => 'workspace-creation',
					mode: 'foreground',
				},
				getAvailability: (_context, input) => {
					if (input === undefined) return { kind: 'enabled' };
					if ('besideWorkspaceId' in input) {
						return workspaceFor({ workspaceId: input.besideWorkspaceId }) === undefined
							? WORKSPACE_MISSING
							: { kind: 'enabled' };
					}
					if ('inProjectId' in input) {
						return projectFor(input.inProjectId) === undefined
							? PROJECT_MISSING
							: { kind: 'enabled' };
					}
					if (!('directoryId' in input)) {
						return input.projectId !== null && projectFor(input.projectId) === undefined
							? PROJECT_MISSING
							: { kind: 'enabled' };
					}
					// A recorded folder stays offered only while some Workspace still records it.
					return projectWorkspaceRuntime
						.getSnapshot()
						.workspaces.some((workspace) => workspace.directory?.id === input.directoryId)
						? { kind: 'enabled' }
						: { kind: 'disabled' };
				},
				handler: {
					execute: (context, input) => {
						let creation: WorkbenchAuthorityCreation;
						if (input !== undefined && 'path' in input) {
							creation = {
								type: 'workspace-created-at-path',
								projectId: input.projectId,
								path: input.path,
								...(input.machine === undefined ? {} : { machine: input.machine }),
								...(input.name === undefined ? {} : { name: input.name }),
							};
						} else if (input !== undefined && 'directoryId' in input) {
							creation = {
								type: 'workspace-created',
								projectId: input.projectId,
								directoryId: input.directoryId,
							};
						} else {
							creation = {
								...sourceOfNewWorkspace(input),
								focusedPanel: resolveFocusedPanel(projectWorkspaceRuntime),
								type: 'workspace-created-beside',
							};
						}
						return createAndEnter(context, creation).then(withoutReceipt);
					},
				},
				id: WORKBENCH_ACTION_IDS.createWorkspace,
				input: workbenchWorkspaceCreateInput,
				title: workbenchMessages.projectCreateWorkspace,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: (input) => input.workspaceId,
					mode: 'foreground',
				},
				getAvailability: (_context, input) =>
					workspaceFor(input) === undefined ? WORKSPACE_MISSING : { kind: 'enabled' },
				// A Workspace that runs nothing closes without asking, and only the authority can tell.
				handler: {
					execute: async (context, input) => {
						if (!(await mayLeave([input.workspaceId]))) return CANCELLED;
						const result = await closeWorkspace(context, {
							type: 'workspace-close-if-idle',
							workspaceId: input.workspaceId,
						});
						if (result.kind !== 'blocked' || result.code !== 'confirmation-required') {
							return result;
						}
						// The question is its own Action, because this one has already asked the authority.
						typedRuntime.execute(WORKBENCH_ACTION_IDS.closeWorkspaceConfirmed, input, {
							scope,
							source: context.source,
						});
						return { kind: 'unchanged' };
					},
				},
				id: WORKBENCH_ACTION_IDS.deleteWorkspace,
				input: workbenchWorkspaceInput,
				title: workbenchMessages.workspaceDelete,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				confirmation: (input) => ({
					...workspaceCloseConfirmation(input),
					watch: (withdraw) =>
						authority.watchClose(
							{ type: 'workspace-close', workspaceId: input.workspaceId },
							withdraw,
						),
				}),
				execution: {
					concurrency: 'serialize',
					concurrencyKey: (input) => input.workspaceId,
					mode: 'foreground',
				},
				getAvailability: (_context, input) =>
					workspaceFor(input) === undefined ? WORKSPACE_MISSING : { kind: 'enabled' },
				handler: {
					execute: (context, input) =>
						closeWorkspace(context, {
							type: 'workspace-close',
							workspaceId: input.workspaceId,
						}),
				},
				id: WORKBENCH_ACTION_IDS.closeWorkspaceConfirmed,
				input: workbenchWorkspaceInput,
				title: workbenchMessages.workspaceDelete,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				execution: projectExecution,
				getAvailability: (_context, input) =>
					projectFor(input.projectId) === undefined ? PROJECT_MISSING : { kind: 'enabled' },
				handler: {
					execute: (context, input) =>
						commit(context, {
							name: input.name,
							projectId: input.projectId,
							type: 'project-renamed',
						}),
				},
				id: WORKBENCH_ACTION_IDS.renameProject,
				input: workbenchProjectRenameInput,
				title: workbenchMessages.projectManage,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: (input) => input.workspaceId,
					mode: 'foreground',
				},
				getAvailability: (_context, input) =>
					workspaceFor(input) === undefined ? WORKSPACE_MISSING : { kind: 'enabled' },
				handler: {
					execute: (context, input) => {
						const workspace = workspaceFor(input);
						if (workspace === undefined) {
							return { code: 'workspace-not-found', kind: 'blocked' };
						}
						return commit(context, {
							name: input.name,
							type: 'workspace-updated',
							workspaceId: input.workspaceId,
						});
					},
				},
				id: WORKBENCH_ACTION_IDS.updateWorkspace,
				input: workbenchWorkspaceUpdateInput,
				title: workbenchMessages.workspaceManage,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				execution: projectExecution,
				getAvailability: (_context, input) =>
					projectFor(input.projectId) === undefined ? PROJECT_MISSING : { kind: 'enabled' },
				handler: {
					execute: (context, input) =>
						commit(context, {
							projectId: input.projectId,
							type: 'project-dissolved',
						}),
				},
				id: WORKBENCH_ACTION_IDS.removeProject,
				input: workbenchProjectInput,
				title: workbenchMessages.projectRemove,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				id: WORKBENCH_ACTION_IDS.setWorkspaceProject,
				title: workbenchMessages.workspaceMoveToProject,
				input: workbenchWorkspaceProjectInput,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: (input) => input.workspaceId,
					mode: 'foreground',
				},
				getAvailability: (_context, input) => {
					if (workspaceFor(input) === undefined) return WORKSPACE_MISSING;
					return input.projectId === null || projectFor(input.projectId) !== undefined
						? { kind: 'enabled' }
						: PROJECT_MISSING;
				},
				handler: {
					execute: (context, input) =>
						commit(context, {
							...input,
							type: 'workspace-project-set',
						}),
				},
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				id: WORKBENCH_ACTION_IDS.createWorkspaceProject,
				title: workbenchMessages.workspaceCreateProject,
				input: workbenchWorkspaceProjectCreateInput,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: (input) => input.workspaceId,
					mode: 'foreground',
				},
				getAvailability: (_context, input) =>
					workspaceFor(input) === undefined ? WORKSPACE_MISSING : { kind: 'enabled' },
				handler: {
					execute: (context, input) =>
						commit(context, {
							...input,
							type: 'workspace-project-created',
						}),
				},
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: categoryProjects,
				id: WORKBENCH_ACTION_IDS.closeProjectWorkspaces,
				title: workbenchMessages.projectCloseAll,
				input: workbenchProjectInput,
				execution: projectExecution,
				getAvailability: (_context, input) =>
					projectFor(input.projectId) === undefined ? PROJECT_MISSING : { kind: 'enabled' },
				confirmation: (input) => ({
					cancelLabel: workbenchMessages.panelCancel,
					confirmLabel: workbenchMessages.panelClose,
					defaultAnswer: 'confirm',
					description: {
						...workbenchMessages.projectCloseAllDescription,
						values: { name: projectFor(input.projectId)?.name ?? '' },
					},
					risk: 'destructive',
					title: {
						...workbenchMessages.projectCloseAllTitle,
						values: {
							count: projectWorkspaceRuntime
								.getSnapshot()
								.workspaces.filter((workspace) => workspace.projectId === input.projectId).length,
						},
					},
					watch: (withdraw) =>
						authority.watchClose(
							{ projectId: input.projectId, type: 'project-workspaces-close' },
							withdraw,
						),
				}),
				handler: {
					execute: async (context, input) => {
						const members = projectWorkspaceRuntime
							.getSnapshot()
							.workspaces.filter((workspace) => workspace.projectId === input.projectId);
						if (!(await mayLeave(members.map(({ id }) => id)))) return CANCELLED;
						return closeAndReturnToTerminal(context, {
							projectId: input.projectId,
							type: 'project-workspaces-close',
						});
					},
				},
			}),
		),
	];
}
