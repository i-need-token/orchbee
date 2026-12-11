import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type ActionSignature,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { sourceControlMessages, type IntlShape } from '@orchbee/i18n';
import { z } from 'zod';

import type { FileError, GitRef } from '../../file-session';
import { scmGraphEntryTab } from '../graph/scm-graph-openings';
import { scmGraphReference, type ScmGraphReference } from '../graph/scm-graph-references';
import type { ScmGraphEntry } from '../graph/scm-graph-tree';
import type { ScmGraphModel, ScmGraphState } from '../graph/ScmGraphModel';
import { readGitChanges } from '../model/readGitChanges';
import { readGitRefs } from '../model/readGitRefs';
import { scmRepositoryNames } from '../model/scm-repository-row';
import type { SourceControlModel } from '../model/SourceControlModel';
import type { ScmViewMode } from '../model/scm-view-state';
import type {
	SourceControlNotifications,
	SourceControlPickEntry,
	SourceControlQuickInput,
} from '../types/source-control-ports';
import { gitFailureNotice } from '../utils/gitFailureNotice';
import { tellGitFailure } from '../utils/tellGitFailure';
import { pickUntilFailed } from '../utils/pickUntilFailed';
import { SCM_NO_REFS_SKIPPED, scmRefEntries, scmShortCommit } from '../utils/scm-ref-entries';
import { openScmTab, type ScmOpenTabInput } from './openScmTab';
import { SCM_VIEW_CATEGORY } from './scm-action-categories';
import { SCM_GRAPH_ACTION_IDS } from './scm-graph-action-ids';
import { scmActionInput } from './scmActionInput';

/** The entry of the graph a command is on. */
interface ScmGraphEntryInput {
	/** The key of the entry's row. */
	readonly entry: string;
}

export type ScmGraphEntryActionId =
	| typeof SCM_GRAPH_ACTION_IDS.compareWith
	| typeof SCM_GRAPH_ACTION_IDS.compareWithMergeBase
	| typeof SCM_GRAPH_ACTION_IDS.compareWithRemote
	| typeof SCM_GRAPH_ACTION_IDS.openChanges;

export type ScmGraphViewActionId = Exclude<
	(typeof SCM_GRAPH_ACTION_IDS)[keyof typeof SCM_GRAPH_ACTION_IDS],
	ScmGraphEntryActionId
>;

export type ScmGraphActionCatalog = {
	readonly [Id in ScmGraphEntryActionId]: ActionSignature<ScmGraphEntryInput>;
} & { readonly [Id in ScmGraphViewActionId]: ActionSignature<void> };

interface ScmGraphActionsOptions {
	readonly intl: IntlShape;
	readonly model: ScmGraphModel;
	readonly notifications: SourceControlNotifications;
	/** The runtime that opens the tabs, which the overlay's open Action is registered in. */
	readonly runtime: ActionRuntime;
	readonly quickInput: SourceControlQuickInput;
	readonly sourceControl: SourceControlModel;
}

/** What the reference picker chooses: every reference, the current ones, or one. */
type ScmGraphFilterChoice = 'all' | 'auto' | ScmGraphReference;

const ALL = 'all';
const AUTO = 'auto';

const ENTRY_INPUT = scmActionInput<ScmGraphEntryInput>(
	'ScmGraphEntryInput',
	'expected-source-control-graph-entry-input',
	z.object({ entry: z.string().min(1) }),
);

const EXECUTION = {
	concurrency: 'reject-duplicate',
	concurrencyKey: () => 'source-control-graph',
	mode: 'foreground',
} as const;

const ENTRY_EXECUTION = {
	concurrency: 'reject-duplicate',
	concurrencyKey: ({ entry }: ScmGraphEntryInput) => entry,
	mode: 'foreground',
} as const;

const CANCELLED: ActionResult<void> = { kind: 'cancelled' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

function enabledWhen(condition: boolean, checked?: boolean): ActionAvailability {
	return { checked, kind: condition ? 'enabled' : 'disabled' };
}

/** VS Code's checks of its reference picker: All and Auto each stand alone. */
function checkedFilter(checked: readonly string[], changed: string): readonly string[] {
	if (!checked.includes(changed)) return checked;
	return changed === ALL || changed === AUTO
		? [changed]
		: checked.filter((id) => id !== ALL && id !== AUTO);
}

/** Registers what the graph's title and its commits offer besides Git's commands on a commit. */
export function registerScmGraphActions(
	typed: TypedActionRuntime<ScmGraphActionCatalog>,
	scope: ActionScope,
	{ intl, model, notifications, quickInput, runtime, sourceControl }: ScmGraphActionsOptions,
): ActionDisposable {
	const { session } = sourceControl;

	/** What a pick that ended without one reports: the failure that ended it, told. */
	const ended = (error: FileError | null): ActionResult<void> => {
		if (error === null || error.code === 'cancelled') return CANCELLED;
		tellGitFailure(notifications, intl, session.workspaceId, error);
		return { failure: { code: error.code }, kind: 'failed' };
	};

	const openTab = (
		context: ActionExecutionContext,
		change: Extract<ScmOpenTabInput, { readonly change: unknown }>['change'],
	): Promise<ActionResult<void>> =>
		openScmTab(runtime, scope, context, {
			change,
			focus: true,
			preview: true,
			terminal: session.terminal,
			workspaceId: session.workspaceId,
		});

	/** VS Code's repository picker: the active one's graph, or one repository's. */
	const pickRepository = async (context: ActionExecutionContext): Promise<ActionResult<void>> => {
		const { repositories, root, rules } = sourceControl.state;
		const paths = repositories.map(({ summary }) => summary.repository);
		const names = scmRepositoryNames(
			paths,
			rules?.separator ?? '/',
			root?.state === 'present' ? root.path : null,
		);
		const outcome = await quickInput.pick<string | null>({
			entries: [
				{
					description: intl.formatMessage(sourceControlMessages.graphActiveRepository),
					id: AUTO,
					kind: 'item',
					label: intl.formatMessage(sourceControlMessages.graphAuto),
					value: null,
				},
				{ kind: 'separator' },
				...paths.map(
					(path): SourceControlPickEntry<string> => ({
						description: path,
						icon: { kind: 'product', name: 'repo' },
						id: path,
						kind: 'item',
						label: names.get(path)?.name ?? path,
						value: path,
					}),
				),
			],
			placeholder: intl.formatMessage(sourceControlMessages.graphRepositoryPlaceholder),
			signal: context.signal,
		});
		if (outcome.kind === 'cancelled') return CANCELLED;
		context.markCommitted();
		model.choose(outcome.value);
		return COMPLETED;
	};

	/** VS Code's reference picker: All, Auto, or any of the references, those shown now first. */
	const pickReferences = async (context: ActionExecutionContext): Promise<ActionResult<void>> => {
		const { filter, repository } = model.state;
		if (filter === null || repository === null) return UNCHANGED;
		const shown = new Set(typeof filter === 'string' ? [] : filter.map(({ id }) => id));
		const entriesOf = (
			refs: readonly GitRef[],
			listed: boolean,
		): readonly SourceControlPickEntry<ScmGraphFilterChoice>[] =>
			scmRefEntries<ScmGraphFilterChoice>(
				{
					intl,
					kinds: ['head', 'remote-head', 'tag'],
					refs: refs.filter((ref) => shown.has(scmGraphReference(ref).id) === listed),
					skipped: SCM_NO_REFS_SKIPPED,
				},
				scmGraphReference,
			).map((entry) =>
				entry.kind === 'item' && typeof entry.value !== 'string'
					? { ...entry, id: entry.value.id }
					: entry,
			);
		const outcome = await pickUntilFailed(context.signal, (signal, fail) =>
			quickInput.pickMany<ScmGraphFilterChoice>({
				change: checkedFilter,
				checked: typeof filter === 'string' ? [filter] : [...shown],
				load: async (loading) => {
					const read = await readGitRefs(session.git, { repository }, loading);
					if (read.kind === 'error') {
						fail(read.error);
						return [];
					}
					const { refs } = read.value;
					const chosen = entriesOf(refs, true).filter(({ kind }) => kind === 'item');
					return [
						{
							description: intl.formatMessage(sourceControlMessages.graphAllReferences),
							id: ALL,
							kind: 'item',
							label: intl.formatMessage(sourceControlMessages.graphAll),
							value: ALL,
						},
						{
							description: intl.formatMessage(sourceControlMessages.graphCurrentReferences),
							id: AUTO,
							kind: 'item',
							label: intl.formatMessage(sourceControlMessages.graphAuto),
							value: AUTO,
						},
						...(chosen.length === 0 ? [] : [{ kind: 'separator' } as const, ...chosen]),
						...entriesOf(refs, false),
					];
				},
				placeholder: intl.formatMessage(sourceControlMessages.graphReferencePlaceholder),
				signal,
			}),
		);
		if (outcome.kind === 'ended') return ended(outcome.error);
		const [first] = outcome.value;
		if (first === undefined) return CANCELLED;
		context.markCommitted();
		model.setFilter(
			typeof first === 'string'
				? first
				: outcome.value.flatMap((choice) => (typeof choice === 'string' ? [] : [choice.id])),
		);
		return COMPLETED;
	};

	/** Opens what changed from a reference to an entry's commit, or says that nothing did. */
	const compare = async (
		context: ActionExecutionContext,
		{ commit, repository, row }: ScmGraphEntry,
		{ commit: from, name }: Pick<ScmGraphReference, 'commit' | 'name'>,
	): Promise<ActionResult<void>> => {
		if (commit === null || from === null) return UNCHANGED;
		const to = commit.commit;
		const names = { from: name, to: row.references[0]?.name ?? scmShortCommit(to) };
		const read = await readGitChanges(session.git, { from, repository, to }, context.signal);
		if (read.kind === 'error') {
			if (read.error.code === 'cancelled') return CANCELLED;
			void notifications.notify({
				message: intl.formatMessage(sourceControlMessages.graphCompareFailed, {
					...names,
					error: gitFailureNotice(intl, read.error).message,
				}),
				severity: 'error',
			});
			return { failure: { code: read.error.code }, kind: 'failed' };
		}
		if (read.value.length === 0) {
			void notifications.notify({
				message: intl.formatMessage(sourceControlMessages.graphCompareNone, names),
				severity: 'info',
			});
			return UNCHANGED;
		}
		return openTab(context, {
			commit: to,
			kind: 'commit-diff',
			parent: from,
			repository,
			reveal: null,
			title: intl.formatMessage(sourceControlMessages.graphCompareTitle, names),
		});
	};

	/** VS Code's Compare with…: the reference is picked. */
	const compareWith = async (
		context: ActionExecutionContext,
		entry: ScmGraphEntry,
	): Promise<ActionResult<void>> => {
		const outcome = await pickUntilFailed(context.signal, (signal, fail) =>
			quickInput.pick<Pick<ScmGraphReference, 'commit' | 'name'>>({
				entries: [],
				load: async (loading) => {
					const read = await readGitRefs(
						session.git,
						{ details: true, repository: entry.repository },
						loading,
					);
					if (read.kind === 'error') {
						fail(read.error);
						return [];
					}
					return scmRefEntries(
						{ intl, kinds: ['head', 'remote-head', 'tag'], refs: read.value.refs },
						({ commit, name }) => ({ commit, name }),
					);
				},
				placeholder: intl.formatMessage(sourceControlMessages.graphComparePick),
				signal,
			}),
		);
		return outcome.kind === 'accepted'
			? compare(context, entry, outcome.value)
			: ended(outcome.error);
	};

	const registerView = (
		id: ScmGraphViewActionId,
		title: ActionMessageDescriptor,
		availability: (state: ScmGraphState) => ActionAvailability,
		execute: (context: ActionExecutionContext) => Promise<ActionResult<void>>,
	): ActionDisposable =>
		typed.register(
			scope,
			defineAction({
				category: SCM_VIEW_CATEGORY,
				execution: EXECUTION,
				getAvailability: () => availability(model.state),
				getDiscoveryAvailability: () => HIDDEN,
				handler: { execute },
				// VS Code parity: the `workbench.scm.action.graph` command of the same name, which its
				// command palette leaves out.
				id,
				input: noActionInput,
				title,
			}),
		);

	const registerMode = (
		id: ScmGraphViewActionId,
		title: ActionMessageDescriptor,
		mode: ScmViewMode,
	): ActionDisposable =>
		registerView(
			id,
			title,
			(state) => enabledWhen(true, state.mode === mode),
			async (context) => {
				context.markCommitted();
				model.setMode(mode);
				return COMPLETED;
			},
		);

	const registerEntry = (
		id: ScmGraphEntryActionId,
		title: ActionMessageDescriptor,
		available: (state: ScmGraphState, entry: ScmGraphEntry) => boolean,
		execute: (context: ActionExecutionContext, entry: ScmGraphEntry) => Promise<ActionResult<void>>,
	): ActionDisposable =>
		typed.register(
			scope,
			defineAction({
				category: SCM_VIEW_CATEGORY,
				execution: ENTRY_EXECUTION,
				getAvailability: (_context, { entry: key }) => {
					const entry = model.entry(key);
					return entry === null ? HIDDEN : enabledWhen(available(model.state, entry));
				},
				// VS Code keeps these out of its command palette, whose commands name no commit.
				getDiscoveryAvailability: () => HIDDEN,
				handler: {
					execute: async (context, { entry: key }) => {
						const entry = model.entry(key);
						return entry === null ? UNCHANGED : execute(context, entry);
					},
				},
				// VS Code parity: workbench.scm.action.graph.viewChanges, git.graph.compareRef,
				// git.graph.compareWithMergeBase and git.graph.compareWithRemote.
				id,
				input: ENTRY_INPUT,
				title,
			}),
		);

	const registrations = [
		registerView(
			SCM_GRAPH_ACTION_IDS.pickRepository,
			sourceControlMessages.graphRepositoryPicker,
			() => (sourceControl.state.repositories.length > 1 ? enabledWhen(true) : HIDDEN),
			pickRepository,
		),
		registerView(
			SCM_GRAPH_ACTION_IDS.pickReferences,
			sourceControlMessages.graphReferencePicker,
			({ empty, filter }) => enabledWhen(!empty && filter !== null),
			pickReferences,
		),
		registerView(
			SCM_GRAPH_ACTION_IDS.revealCurrent,
			sourceControlMessages.graphRevealCurrent,
			({ currentShown, empty }) => enabledWhen(!empty && currentShown),
			async (context) => {
				context.markCommitted();
				await model.revealCurrent();
				return COMPLETED;
			},
		),
		registerView(
			SCM_GRAPH_ACTION_IDS.refresh,
			sourceControlMessages.refresh,
			({ repository }) => enabledWhen(repository !== null),
			async (context) => {
				context.markCommitted();
				await model.refresh();
				return COMPLETED;
			},
		),
		registerMode(SCM_GRAPH_ACTION_IDS.viewAsList, sourceControlMessages.viewAsList, 'list'),
		registerMode(SCM_GRAPH_ACTION_IDS.viewAsTree, sourceControlMessages.viewAsTree, 'tree'),
		registerEntry(
			SCM_GRAPH_ACTION_IDS.openChanges,
			sourceControlMessages.timelineOpenChanges,
			() => true,
			(context, entry) => openTab(context, scmGraphEntryTab(intl, entry)),
		),
		registerEntry(
			SCM_GRAPH_ACTION_IDS.compareWithRemote,
			sourceControlMessages.graphCompareWithRemote,
			({ head }, { commit }) => commit !== null && head.remote !== null,
			async (context, entry) => {
				const { remote } = model.state.head;
				return remote === null ? UNCHANGED : compare(context, entry, remote);
			},
		),
		registerEntry(
			SCM_GRAPH_ACTION_IDS.compareWithMergeBase,
			sourceControlMessages.graphCompareWithMergeBase,
			({ head }, { commit }) => commit !== null && head.base !== null,
			async (context, entry) => {
				const { base } = model.state.head;
				return base === null ? UNCHANGED : compare(context, entry, base);
			},
		),
		registerEntry(
			SCM_GRAPH_ACTION_IDS.compareWith,
			sourceControlMessages.graphCompareWith,
			(_state, { commit }) => commit !== null,
			compareWith,
		),
	];
	return {
		dispose: () => {
			for (const registration of registrations) registration.dispose();
		},
	};
}
