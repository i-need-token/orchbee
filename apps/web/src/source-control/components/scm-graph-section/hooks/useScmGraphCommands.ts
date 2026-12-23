import {
	createTypedActionRuntime,
	type ActionInvocationSource,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import * as React from 'react';

import {
	registerScmCommitActions,
	type ScmCommitActionCatalog,
} from '../../../actions/registerScmCommitActions';
import {
	registerScmGraphActions,
	type ScmGraphActionCatalog,
	type ScmGraphEntryActionId,
	type ScmGraphViewActionId,
} from '../../../actions/registerScmGraphActions';
import { SCM_COMMIT_ACTION_IDS } from '../../../actions/scm-commit-action-ids';
import { scmGraphEntryKey, type ScmGraphEntry } from '../../../graph/scm-graph-tree';
import type { ScmGraphModel } from '../../../graph/ScmGraphModel';
import type { SourceControlModel } from '../../../model/SourceControlModel';
import type { SourceControlMenuCommand } from '../../../types/source-control-menu';
import type {
	SourceControlNotifications,
	SourceControlQuickInput,
} from '../../../types/source-control-ports';
import { gitGraphOpening } from '../../../utils/gitGraphOpening';

/** What the Graph's controls run besides Git's commands. */
export interface ScmGraphCommands {
	/** Whether a command of the title can run now. */
	available(id: ScmGraphViewActionId): boolean;
	copyHash(commit: string, source: ActionInvocationSource): void;
	copyMessage(message: string, source: ActionInvocationSource): void;
	/** The menu row of a command on an entry. */
	entryRow(
		id: ScmGraphEntryActionId,
		title: MessageDescriptor,
		entry: ScmGraphEntry,
	): SourceControlMenuCommand;
	/**
	 * Opens a repository's whole history as a graph in a tab, at a commit where one is given; null
	 * where the window shows none.
	 */
	openGitGraph(
		repository: string,
		commit?: string,
	): ((source: ActionInvocationSource) => void) | null;
	/** Opens a commit's page on GitHub. */
	openOnGitHub(commit: string, repositoryUrl: string, source: ActionInvocationSource): void;
	run(id: ScmGraphViewActionId, source: ActionInvocationSource): void;
	runOn(id: ScmGraphEntryActionId, entry: ScmGraphEntry, source: ActionInvocationSource): void;
	/** The menu row of a command of the title. */
	viewRow(id: ScmGraphViewActionId, title: MessageDescriptor): SourceControlMenuCommand;
	/** Writes to a commit's author. */
	writeToAuthor(email: string): void;
}

interface UseScmGraphCommandsOptions {
	readonly model: ScmGraphModel | null;
	readonly notifications: SourceControlNotifications;
	readonly openExternal: ((target: string) => void) | undefined;
	readonly quickInput: SourceControlQuickInput;
	readonly runtime: ActionRuntime;
	/** The Graph's own scope, which its Actions register in. */
	readonly scope: ActionScope;
	readonly sourceControl: SourceControlModel;
}

/** Registers the Graph's Actions while it shows its rows, and returns what runs them. */
export function useScmGraphCommands({
	model,
	notifications,
	openExternal,
	quickInput,
	runtime,
	scope,
	sourceControl,
}: UseScmGraphCommandsOptions): ScmGraphCommands {
	const intl = useOrchbeeIntl();
	const commits = React.useMemo(
		() => createTypedActionRuntime<ScmCommitActionCatalog>(runtime),
		[runtime],
	);
	const graph = React.useMemo(
		() => createTypedActionRuntime<ScmGraphActionCatalog>(runtime),
		[runtime],
	);
	React.useEffect(() => {
		const registration = registerScmCommitActions(commits, scope, { openExternal });
		return () => registration.dispose();
	}, [commits, openExternal, scope]);
	React.useEffect(() => {
		if (model === null) return undefined;
		const registration = registerScmGraphActions(graph, scope, {
			intl,
			model,
			notifications,
			quickInput,
			runtime,
			sourceControl,
		});
		return () => registration.dispose();
	}, [graph, intl, model, notifications, quickInput, runtime, scope, sourceControl]);
	return React.useMemo((): ScmGraphCommands => {
		const inputOf = (entry: ScmGraphEntry): { readonly entry: string } => ({
			entry: scmGraphEntryKey(entry),
		});
		const resolve = (id: ScmGraphViewActionId) =>
			graph.resolveAction(id, undefined, { scope, source: 'menu' })?.availability ?? null;
		const run: ScmGraphCommands['run'] = (id, source) => {
			graph.execute(id, undefined, { scope, source });
		};
		const runOn: ScmGraphCommands['runOn'] = (id, entry, source) => {
			graph.execute(id, inputOf(entry), { scope, source });
		};
		return {
			available: (id) => resolve(id)?.kind === 'enabled',
			copyHash: (commit, source) => {
				commits.execute(SCM_COMMIT_ACTION_IDS.copyHash, { commit }, { scope, source });
			},
			copyMessage: (message, source) => {
				commits.execute(SCM_COMMIT_ACTION_IDS.copyMessage, { message }, { scope, source });
			},
			entryRow: (id, title, entry) => ({
				checked: false,
				disabled:
					graph.resolveAction(id, inputOf(entry), { scope, source: 'menu' })?.availability.kind !==
					'enabled',
				id,
				label: intl.formatMessage(title),
				onSelect: () => runOn(id, entry, 'menu'),
			}),
			openGitGraph: (repository, commit) =>
				gitGraphOpening({ runtime, scope, session: sourceControl.session }, repository, commit),
			openOnGitHub: (commit, repositoryUrl, source) => {
				commits.execute(
					SCM_COMMIT_ACTION_IDS.openOnGitHub,
					{ commit, repositoryUrl },
					{ scope, source },
				);
			},
			run,
			runOn,
			viewRow: (id, title) => {
				const availability = resolve(id);
				return {
					checked:
						availability !== null &&
						availability.kind !== 'hidden' &&
						availability.checked === true,
					disabled: availability?.kind !== 'enabled',
					id,
					label: intl.formatMessage(title),
					onSelect: () => run(id, 'menu'),
				};
			},
			writeToAuthor: (email) => {
				commits.execute(
					SCM_COMMIT_ACTION_IDS.writeToAuthor,
					{ email },
					{ scope, source: 'button' },
				);
			},
		};
	}, [commits, graph, intl, runtime, scope, sourceControl]);
}
