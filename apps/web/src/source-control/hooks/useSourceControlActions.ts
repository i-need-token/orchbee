import {
	createTypedActionRuntime,
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionInvocationSource,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type ActionSignature,
} from '@orchbee/actions';
import {
	gitGraphMessages,
	sourceControlMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import * as React from 'react';
import { z } from 'zod';

import type { FileResult, FileWorkspaceSession } from '../../file-session';
import { GIT_GRAPH_ACTION_IDS } from '../../git-graph-actions';
import { SCM_GIT_CATEGORY, SCM_VIEW_CATEGORY } from '../actions/scm-action-categories';
import { scmActionInput } from '../actions/scmActionInput';
import { scmRepositoryNames } from '../model/scm-repository-row';
import { scmRepositoryPickEntries } from '../model/scmRepositoryPickEntries';
import type { SourceControlModel } from '../model/SourceControlModel';
import type {
	ScmRepositorySelectionMode,
	ScmRepositorySortKey,
	ScmViewMode,
	ScmViewSortKey,
} from '../model/scm-view-state';
import type {
	SourceControlMenuCommand,
	SourceControlMenuGroup,
} from '../types/source-control-menu';
import type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlQuickInput,
} from '../types/source-control-ports';
import { gitGraphOpening } from '../utils/gitGraphOpening';
import { gitRequestId } from '../utils/gitRequestId';
import { markRepositoriesSafe } from '../utils/markRepositoriesSafe';
import { runWithSessionKept } from '../utils/runWithSessionKept';
import { tellGitFailure } from '../utils/tellGitFailure';

const SOURCE_CONTROL_ACTION_IDS = {
	collapseAllRepositories: 'source-control.repositories.collapse-all',
	expandAllRepositories: 'source-control.repositories.expand-all',
	initializeRepository: 'source-control.repository.initialize',
	manageUnsafeRepositories: 'source-control.unsafe-repositories.manage',
	openParentRepositories: 'source-control.parent-repositories.open',
	reopenClosedRepositories: 'source-control.closed-repositories.reopen',
	selectMultipleRepositories: 'source-control.repositories.select-multiple',
	selectSingleRepository: 'source-control.repositories.select-single',
	showGitOutput: 'source-control.git-output.show',
	sortByName: 'source-control.changes.sort-by-name',
	sortByPath: 'source-control.changes.sort-by-path',
	sortByStatus: 'source-control.changes.sort-by-status',
	sortRepositoriesByDiscoveryTime: 'source-control.repositories.sort-by-discovery-time',
	sortRepositoriesByName: 'source-control.repositories.sort-by-name',
	sortRepositoriesByPath: 'source-control.repositories.sort-by-path',
	viewAsList: 'source-control.changes.view-as-list',
	viewAsTree: 'source-control.changes.view-as-tree',
} as const;

/** Shows a repository in Changes, or no longer. */
const TOGGLE_REPOSITORY_ID = 'source-control.repositories.toggle';

interface SourceControlRepositoryInput {
	readonly repository: string;
}

type SourceControlActionId =
	(typeof SOURCE_CONTROL_ACTION_IDS)[keyof typeof SOURCE_CONTROL_ACTION_IDS];

type SourceControlActionCatalog = {
	readonly [Id in SourceControlActionId]: ActionSignature<void>;
} & { readonly [TOGGLE_REPOSITORY_ID]: ActionSignature<SourceControlRepositoryInput> };

const REPOSITORY_INPUT = scmActionInput<SourceControlRepositoryInput>(
	'SourceControlRepositoryInput',
	'expected-source-control-repository-input',
	z.object({ repository: z.string().min(1) }),
);

const VIEW_MODE_ACTIONS = [
	{
		id: SOURCE_CONTROL_ACTION_IDS.viewAsList,
		mode: 'list',
		title: sourceControlMessages.viewAsList,
	},
	{
		id: SOURCE_CONTROL_ACTION_IDS.viewAsTree,
		mode: 'tree',
		title: sourceControlMessages.viewAsTree,
	},
] as const satisfies readonly {
	readonly id: SourceControlActionId;
	readonly mode: ScmViewMode;
	readonly title: MessageDescriptor;
}[];

const SORT_ACTIONS = [
	{
		id: SOURCE_CONTROL_ACTION_IDS.sortByName,
		sortKey: 'name',
		title: sourceControlMessages.sortByName,
	},
	{
		id: SOURCE_CONTROL_ACTION_IDS.sortByPath,
		sortKey: 'path',
		title: sourceControlMessages.sortByPath,
	},
	{
		id: SOURCE_CONTROL_ACTION_IDS.sortByStatus,
		sortKey: 'status',
		title: sourceControlMessages.sortByStatus,
	},
] as const satisfies readonly {
	readonly id: SourceControlActionId;
	readonly sortKey: ScmViewSortKey;
	readonly title: MessageDescriptor;
}[];

const REPOSITORY_SORT_ACTIONS = [
	{
		id: SOURCE_CONTROL_ACTION_IDS.sortRepositoriesByDiscoveryTime,
		sortKey: 'discovery-time',
		title: sourceControlMessages.sortRepositoriesByDiscoveryTime,
	},
	{
		id: SOURCE_CONTROL_ACTION_IDS.sortRepositoriesByName,
		sortKey: 'name',
		title: sourceControlMessages.sortRepositoriesByName,
	},
	{
		id: SOURCE_CONTROL_ACTION_IDS.sortRepositoriesByPath,
		sortKey: 'path',
		title: sourceControlMessages.sortRepositoriesByPath,
	},
] as const satisfies readonly {
	readonly id: SourceControlActionId;
	readonly sortKey: ScmRepositorySortKey;
	readonly title: MessageDescriptor;
}[];

const REPOSITORY_ROWS_ACTIONS = [
	{
		collapse: true,
		id: SOURCE_CONTROL_ACTION_IDS.collapseAllRepositories,
		title: sourceControlMessages.collapseAllRepositories,
	},
	{
		collapse: false,
		id: SOURCE_CONTROL_ACTION_IDS.expandAllRepositories,
		title: sourceControlMessages.expandAllRepositories,
	},
] as const satisfies readonly {
	readonly collapse: boolean;
	readonly id: SourceControlActionId;
	readonly title: MessageDescriptor;
}[];

const SELECTION_MODE_ACTIONS = [
	{
		id: SOURCE_CONTROL_ACTION_IDS.selectSingleRepository,
		mode: 'single',
		title: sourceControlMessages.selectSingleRepository,
	},
	{
		id: SOURCE_CONTROL_ACTION_IDS.selectMultipleRepositories,
		mode: 'multiple',
		title: sourceControlMessages.selectMultipleRepositories,
	},
] as const satisfies readonly {
	readonly id: SourceControlActionId;
	readonly mode: ScmRepositorySelectionMode;
	readonly title: MessageDescriptor;
}[];

interface UseSourceControlActionsOptions {
	readonly gitSessions: SourceControlGitSessions;
	readonly model: SourceControlModel | null;
	readonly notifications: SourceControlNotifications;
	readonly quickInput: SourceControlQuickInput;
	readonly runtime: ActionRuntime;
	/** Source Control's own scope, which its Actions register in. */
	readonly scope: ActionScope;
	readonly session: FileWorkspaceSession | null;
}

/**
 * What the view's controls run: the welcome's buttons, the Changes title's buttons, the View & Sort
 * submenu's rows and the last row of Git's menus.
 */
export interface SourceControlCommands {
	/** Collapses the row of every repository Changes shows. */
	readonly collapseAllRepositories: () => void;
	/** Expands the row of every repository Changes shows. */
	readonly expandAllRepositories: () => void;
	/** A repository's menu ends with Open Git Graph and Show Git Output, resolved now. */
	readonly gitViews: (repository: string) => SourceControlMenuGroup;
	readonly initializeRepository: () => void;
	readonly manageUnsafeRepositories: () => void;
	/** What opens a repository's whole history as a graph, resolved now; null where no graph shows. */
	readonly openGitGraph: (repository: string) => ((source: ActionInvocationSource) => void) | null;
	readonly openParentRepositories: () => void;
	readonly reopenClosedRepositories: () => void;
	/** How the repositories are sorted, then whether Changes shows one or several, resolved now. */
	readonly sortAndSelectRepositories: () => readonly SourceControlMenuGroup[];
	/**
	 * The submenu's groups, View as List or Tree, then the three sorts, resolved now. Where there are
	 * several repositories they follow a Repositories submenu, which starts with those Changes can show.
	 */
	readonly viewAndSort: () => readonly SourceControlMenuGroup[];
}

const EXECUTION = {
	concurrency: 'reject-duplicate',
	concurrencyKey: () => 'source-control',
	mode: 'foreground',
} as const;

const SHOW = {
	concurrency: 'parallel',
	concurrencyKey: () => 'source-control.show',
	mode: 'foreground',
} as const;

function enabledWhen(condition: boolean, checked?: boolean): ActionAvailability {
	return { checked, kind: condition ? 'enabled' : 'disabled' };
}

/**
 * Source Control's Actions while the view shows: VS Code's View & Sort commands, which include those
 * that choose and sort the repositories; Collapse All Repositories and Expand All Repositories while
 * Changes shows several; the Git commands its welcome offers, Initialize Repository,
 * Open Repositories In Parent Folders, Manage Unsafe Repositories and Reopen Closed Repositories; and
 * Show Git Output. A Git failure shows as an error card in VS Code's words.
 */
export function useSourceControlActions({
	gitSessions,
	model,
	notifications,
	quickInput,
	runtime,
	scope,
	session,
}: UseSourceControlActionsOptions): SourceControlCommands {
	const intl = useOrchbeeIntl();
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<SourceControlActionCatalog>(runtime),
		[runtime],
	);
	React.useEffect(() => {
		// Each Git call follows the Action's commit point, so a cancellation that stops one leaves what
		// it did unknown: the Action fails rather than cancels, and nobody is told.
		const settle = (result: FileResult<unknown>): ActionResult<void> => {
			if (result.kind === 'ok') return { kind: 'completed' };
			if (session !== null) {
				tellGitFailure(notifications, intl, session, result.error);
			}
			return { failure: { code: result.error.code }, kind: 'failed' };
		};
		/** VS Code's repository picker, which resolves to the chosen paths, or null. */
		const pickRepositories = async (
			repositories: readonly string[],
			title: string,
			placeholder: string,
		): Promise<readonly string[] | null> => {
			if (model === null) return null;
			const entries = scmRepositoryPickEntries(repositories, {
				allLabel: intl.formatMessage(sourceControlMessages.repositoryPickerAll),
				compareNames: model.compareNames,
				separator: model.state.rules?.separator ?? '/',
			});
			const outcome = await quickInput.pick({ entries, placeholder, title });
			return outcome.kind === 'accepted' ? outcome.value : null;
		};
		const registrations = [
			...VIEW_MODE_ACTIONS.map(({ id, mode, title }) =>
				typedRuntime.register(
					scope,
					defineAction({
						category: SCM_VIEW_CATEGORY,
						execution: EXECUTION,
						getAvailability: () => enabledWhen(model !== null, model?.state.view.mode === mode),
						handler: {
							execute: (context) => {
								if (model === null) return { kind: 'unsupported' };
								context.markCommitted();
								model.setViewMode(mode);
								return { kind: 'completed' };
							},
						},
						// VS Code parity: workbench.scm.action.setListViewMode, setTreeViewMode.
						id,
						input: noActionInput,
						title,
					}),
				),
			),
			...SORT_ACTIONS.map(({ id, sortKey, title }) =>
				typedRuntime.register(
					scope,
					defineAction({
						category: SCM_VIEW_CATEGORY,
						execution: EXECUTION,
						// A tree sorts by name, folders first, so the list's sorts wait for list view.
						getAvailability: () =>
							enabledWhen(model?.state.view.mode === 'list', model?.state.view.sortKey === sortKey),
						handler: {
							execute: (context) => {
								if (model === null) return { kind: 'unsupported' };
								context.markCommitted();
								model.setSortKey(sortKey);
								return { kind: 'completed' };
							},
						},
						// VS Code parity: workbench.scm.action.setSortKey.{name,path,status}.
						id,
						input: noActionInput,
						title,
					}),
				),
			),
			...REPOSITORY_SORT_ACTIONS.map(({ id, sortKey, title }) =>
				typedRuntime.register(
					scope,
					defineAction({
						category: SCM_VIEW_CATEGORY,
						execution: EXECUTION,
						getAvailability: () =>
							enabledWhen(model !== null, model?.state.repositoriesView.sortKey === sortKey),
						handler: {
							execute: (context) => {
								if (model === null) return { kind: 'unsupported' };
								context.markCommitted();
								model.setRepositorySortKey(sortKey);
								return { kind: 'completed' };
							},
						},
						// VS Code parity: workbench.scm.action.repositories.setSortKey.{discoveryTime,name,path}.
						id,
						input: noActionInput,
						title,
					}),
				),
			),
			...SELECTION_MODE_ACTIONS.map(({ id, mode, title }) =>
				typedRuntime.register(
					scope,
					defineAction({
						category: SCM_VIEW_CATEGORY,
						execution: EXECUTION,
						getAvailability: () => enabledWhen(model !== null, model?.state.selectionMode === mode),
						handler: {
							execute: (context) => {
								if (model === null) return { kind: 'unsupported' };
								context.markCommitted();
								model.setSelectionMode(mode);
								return { kind: 'completed' };
							},
						},
						// VS Code parity: workbench.scm.action.repositories.setSelectionMode.{single,multiple}.
						id,
						input: noActionInput,
						title,
					}),
				),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: SCM_VIEW_CATEGORY,
					execution: EXECUTION,
					getAvailability: (_context, { repository }) => {
						const visible = model?.state.visible ?? [];
						const shown = visible.some(({ summary }) => summary.repository === repository);
						// The only repository Changes shows stays, as VS Code's does.
						return enabledWhen(model !== null && !(shown && visible.length === 1), shown);
					},
					// The row of VS Code's Repositories submenu names a repository, which its palette cannot.
					getDiscoveryAvailability: () => ({ kind: 'hidden' }),
					handler: {
						execute: (context, { repository }) => {
							if (model === null) return { kind: 'unsupported' };
							context.markCommitted();
							model.toggleRepository(repository);
							return { kind: 'completed' };
						},
					},
					// VS Code parity: workbench.scm.action.toggleRepositoryVisibility.
					id: TOGGLE_REPOSITORY_ID,
					input: REPOSITORY_INPUT,
					title: sourceControlMessages.toggleRepository,
				}),
			),
			...REPOSITORY_ROWS_ACTIONS.map(({ collapse, id, title }) =>
				typedRuntime.register(
					scope,
					defineAction({
						category: SCM_VIEW_CATEGORY,
						execution: EXECUTION,
						getAvailability: () => enabledWhen((model?.state.visible.length ?? 0) > 1),
						// VS Code leaves both out of its palette and offers them on the Changes title.
						getDiscoveryAvailability: () => ({ kind: 'hidden' }),
						handler: {
							execute: (context) => {
								if (model === null) return { kind: 'unsupported' };
								context.markCommitted();
								if (collapse) model.collapseRepositories();
								else model.expandRepositories();
								return { kind: 'completed' };
							},
						},
						// VS Code parity: workbench.scm.action.collapseAllRepositories, expandAllRepositories.
						id,
						input: noActionInput,
						title,
					}),
				),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: SCM_GIT_CATEGORY,
					execution: EXECUTION,
					getAvailability: () => enabledWhen(model?.state.root?.state === 'present'),
					handler: {
						execute: async (context): Promise<ActionResult<void>> => {
							const root = model?.state.root;
							if (session === null || root?.state !== 'present') return { kind: 'unsupported' };
							context.markCommitted();
							// VS Code's `git.init` from the welcome initializes the open folder itself.
							const mutation = { op: 'init', path: root.path } as const;
							return runWithSessionKept(gitSessions, session, async () =>
								settle(await session.git.run(gitRequestId(), mutation, context.signal)),
							);
						},
					},
					// VS Code parity: git.init.
					id: SOURCE_CONTROL_ACTION_IDS.initializeRepository,
					input: noActionInput,
					title: sourceControlMessages.welcomeInitialize,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: SCM_GIT_CATEGORY,
					execution: EXECUTION,
					getAvailability: () =>
						enabledWhen((model?.state.workspace.summary?.candidates.length ?? 0) > 0),
					handler: {
						execute: async (context): Promise<ActionResult<void>> => {
							const candidates = model?.state.workspace.summary?.candidates ?? [];
							if (session === null || candidates.length === 0) return { kind: 'unsupported' };
							const chosen = await pickRepositories(
								candidates,
								intl.formatMessage(sourceControlMessages.parentRepositoriesTitle),
								intl.formatMessage(sourceControlMessages.parentRepositoriesPlaceholder),
							);
							if (chosen === null) return { kind: 'cancelled' };
							context.markCommitted();
							for (const repository of chosen) {
								const result = settle(
									await session.grants.consentRepository(repository, context.signal),
								);
								if (result.kind !== 'completed') return result;
							}
							return { kind: 'completed' };
						},
					},
					// VS Code parity: git.openRepositoriesInParentFolders.
					id: SOURCE_CONTROL_ACTION_IDS.openParentRepositories,
					input: noActionInput,
					title: sourceControlMessages.parentRepositoriesTitle,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: SCM_GIT_CATEGORY,
					execution: EXECUTION,
					getAvailability: () =>
						enabledWhen((model?.state.workspace.summary?.unsafe.length ?? 0) > 0),
					handler: {
						execute: async (context): Promise<ActionResult<void>> => {
							const unsafe = model?.state.workspace.summary?.unsafe ?? [];
							if (session === null || unsafe.length === 0) return { kind: 'unsupported' };
							const chosen = await pickRepositories(
								unsafe,
								intl.formatMessage(sourceControlMessages.unsafeRepositoriesTitle),
								intl.formatMessage(sourceControlMessages.unsafeRepositoriesPlaceholder),
							);
							if (chosen === null) return { kind: 'cancelled' };
							context.markCommitted();
							// Marked safe in the global Git configuration, discovery opens each one.
							return runWithSessionKept(gitSessions, session, async () => {
								const error = await markRepositoriesSafe(session, chosen, context.signal);
								return error === null ? { kind: 'completed' } : settle({ error, kind: 'error' });
							});
						},
					},
					// VS Code parity: git.manageUnsafeRepositories.
					id: SOURCE_CONTROL_ACTION_IDS.manageUnsafeRepositories,
					input: noActionInput,
					title: sourceControlMessages.unsafeRepositoriesTitle,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: SCM_GIT_CATEGORY,
					execution: EXECUTION,
					getAvailability: () => enabledWhen((model?.state.closed ?? 0) > 0),
					handler: {
						execute: async (context): Promise<ActionResult<void>> => {
							const closed = model?.closedRepositories ?? [];
							if (model === null || closed.length === 0) return { kind: 'unsupported' };
							const chosen = await pickRepositories(
								closed,
								intl.formatMessage(sourceControlMessages.closedRepositoriesTitle),
								intl.formatMessage(sourceControlMessages.closedRepositoriesPlaceholder),
							);
							if (chosen === null) return { kind: 'cancelled' };
							context.markCommitted();
							model.reopen(chosen);
							return { kind: 'completed' };
						},
					},
					// VS Code parity: git.reopenClosedRepositories.
					id: SOURCE_CONTROL_ACTION_IDS.reopenClosedRepositories,
					input: noActionInput,
					title: sourceControlMessages.closedRepositoriesTitle,
				}),
			),
			typedRuntime.register(
				scope,
				defineAction({
					category: SCM_GIT_CATEGORY,
					execution: SHOW,
					getAvailability: () => enabledWhen(session !== null),
					handler: {
						execute: (context): ActionResult<void> => {
							if (session === null) return { kind: 'unsupported' };
							context.markCommitted();
							notifications.showGitOutput(session);
							return { kind: 'completed' };
						},
					},
					// VS Code parity: git.showOutput.
					id: SOURCE_CONTROL_ACTION_IDS.showGitOutput,
					input: noActionInput,
					title: sourceControlMessages.showGitOutput,
				}),
			),
		];
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [gitSessions, intl, model, notifications, quickInput, scope, session, typedRuntime]);
	return React.useMemo(() => {
		const run = (actionId: SourceControlActionId, source: 'button' | 'menu'): void => {
			typedRuntime.execute(actionId, undefined, { scope, source });
		};
		const menuCommand = (
			id: SourceControlActionId,
			title: MessageDescriptor,
		): SourceControlMenuCommand => {
			const availability = typedRuntime.resolveAction(id, undefined, { scope, source: 'menu' })
				?.availability ?? { kind: 'hidden' };
			return {
				checked: availability.kind !== 'hidden' && availability.checked === true,
				disabled: availability.kind !== 'enabled',
				id,
				label: intl.formatMessage(title),
				onSelect: () => run(id, 'menu'),
			};
		};
		const sortAndSelectRepositories = (): readonly SourceControlMenuGroup[] => [
			{
				kind: 'choice',
				rows: REPOSITORY_SORT_ACTIONS.map(({ id, title }) => menuCommand(id, title)),
			},
			{
				kind: 'choice',
				rows: SELECTION_MODE_ACTIONS.map(({ id, title }) => menuCommand(id, title)),
			},
		];
		const repositoriesSubmenu = (): readonly SourceControlMenuGroup[] => {
			const { repositories = [], rules } = model?.state ?? {};
			if (repositories.length < 2) return [];
			const paths = repositories.map(({ summary }) => summary.repository);
			const names = scmRepositoryNames(paths, rules?.separator ?? '/', null);
			const toggles = paths.map((repository): SourceControlMenuCommand => {
				const input = { repository };
				const availability = typedRuntime.resolveAction(TOGGLE_REPOSITORY_ID, input, {
					scope,
					source: 'menu',
				})?.availability;
				return {
					checked: availability?.kind !== 'hidden' && availability?.checked === true,
					disabled: availability?.kind !== 'enabled',
					id: repository,
					label: names.get(repository)?.name ?? repository,
					onSelect: () => {
						typedRuntime.execute(TOGGLE_REPOSITORY_ID, input, { scope, source: 'menu' });
					},
				};
			});
			const submenu = {
				groups: [{ kind: 'toggles', rows: toggles } as const, ...sortAndSelectRepositories()],
				id: 'repositories',
				label: intl.formatMessage(sourceControlMessages.repositories),
			};
			return [{ kind: 'rows', rows: [submenu] }];
		};
		const openGitGraph: SourceControlCommands['openGitGraph'] = (repository) =>
			session === null ? null : gitGraphOpening({ runtime, scope, session }, repository);
		return {
			collapseAllRepositories: () =>
				run(SOURCE_CONTROL_ACTION_IDS.collapseAllRepositories, 'button'),
			expandAllRepositories: () => run(SOURCE_CONTROL_ACTION_IDS.expandAllRepositories, 'button'),
			gitViews: (repository) => {
				const openGraph = openGitGraph(repository);
				return {
					kind: 'rows',
					rows: [
						...(openGraph === null
							? []
							: [
									{
										checked: false,
										disabled: false,
										id: GIT_GRAPH_ACTION_IDS.open,
										label: intl.formatMessage(gitGraphMessages.open),
										onSelect: () => openGraph('menu'),
									},
								]),
						menuCommand(
							SOURCE_CONTROL_ACTION_IDS.showGitOutput,
							sourceControlMessages.showGitOutput,
						),
					],
				};
			},
			initializeRepository: () => run(SOURCE_CONTROL_ACTION_IDS.initializeRepository, 'button'),
			manageUnsafeRepositories: () =>
				run(SOURCE_CONTROL_ACTION_IDS.manageUnsafeRepositories, 'button'),
			openGitGraph,
			openParentRepositories: () => run(SOURCE_CONTROL_ACTION_IDS.openParentRepositories, 'button'),
			reopenClosedRepositories: () =>
				run(SOURCE_CONTROL_ACTION_IDS.reopenClosedRepositories, 'button'),
			sortAndSelectRepositories,
			viewAndSort: () => [
				...repositoriesSubmenu(),
				{ kind: 'choice', rows: VIEW_MODE_ACTIONS.map(({ id, title }) => menuCommand(id, title)) },
				{ kind: 'choice', rows: SORT_ACTIONS.map(({ id, title }) => menuCommand(id, title)) },
			],
		};
	}, [intl, model, runtime, scope, session, typedRuntime]);
}
