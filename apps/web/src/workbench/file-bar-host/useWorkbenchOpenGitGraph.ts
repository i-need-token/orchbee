import {
	defineAction,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { gitGraphMessages, sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';
import { z } from 'zod';

import {
	filePathName,
	isFilePathWithin,
	relativeFilePath,
	type FileRecordStorage,
	type FileResource,
	type FileSessionRegistry,
	type FileWorkspaceSession,
	type GitRepositorySummary,
} from '../../file-session';
import {
	GIT_GRAPH_ACTION_IDS,
	type GitGraphAim,
	type GitGraphFiles,
	type OpenGitGraphInput,
} from '../../git-graph-actions';
import { scmActionInput } from '../../source-control';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchQuickInputSessions } from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import { readOpenedRepository, writeOpenedRepository } from './git-graph-opened-storage';
import { looseRulesOf } from './looseRulesOf';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import type { useWorkbenchGitGraphs } from './useWorkbenchGitGraphs';

interface UseWorkbenchOpenGitGraphOptions {
	/** The Workbench's own scope, where the Action resolves. */
	readonly actionScope: ActionScope;
	readonly fileOverlay: Pick<
		WorkbenchFileOverlayView,
		'activeFile' | 'openEditor' | 'typedRuntime'
	>;
	/** Has a repository's graph go to something once its tab is open. */
	readonly goTo: ReturnType<typeof useWorkbenchGitGraphs>['goTo'];
	/** The machine that holds a Workspace's files, by its id. */
	readonly machineOf: (workspaceId: string) => string;
	readonly notifications: WorkbenchNotificationQueue;
	readonly quickInput: WorkbenchQuickInputSessions;
	/** The Client's file sessions; without them no graph opens. */
	readonly sessions: FileSessionRegistry | null;
	readonly showSourceControl: () => void;
	/** Where the device keeps what it remembers of Workspaces; absent where it keeps nothing. */
	readonly storage: FileRecordStorage | undefined;
	/** The machine a tab of a terminal's files names, where it is not the Workspace's. */
	readonly tabMachine: (workspaceId: string, terminal: string | null) => string | undefined;
	/** The terminal whose files the File Bar shows; null for the Workspace's own. */
	readonly terminal: string | null;
	/** The active Workspace; null outside a Workspace. */
	readonly workspaceId: string | null;
}

/** How long a session that shows no repository has to find one: it never says that it looked everywhere. */
const FOUND_WITHIN_MS = 3000;
/** How long the graph of a repository already known waits for the others, which only its name asks for. */
const NAMED_WITHIN_MS = 300;

const CATEGORY = { id: 'git', title: sourceControlMessages.actionCategory };
const KEYWORDS = [gitGraphMessages.openKeywordLog, gitGraphMessages.openKeywordHistory];
const CANCELLED: ActionResult<void> = { kind: 'cancelled' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

const FILES = {
	terminal: z.string().min(1).nullable(),
	workspaceId: z.string().min(1),
};
const openGitGraphInput = scmActionInput<OpenGitGraphInput>(
	'OpenGitGraphInput',
	'expected-open-git-graph-input',
	z
		.union([
			z.strictObject({
				...FILES,
				commit: z.string().min(1).optional(),
				repository: z.string().min(1),
			}),
			z.strictObject({ ...FILES, path: z.string().min(1) }),
			z.strictObject(FILES),
		])
		.optional(),
);

/** The repositories a session shows, once it has found any or had its time to. */
async function repositoriesOf(
	{ git }: FileWorkspaceSession,
	signal: AbortSignal,
	withinMs: number,
): Promise<readonly GitRepositorySummary[]> {
	const ending = AbortSignal.any([signal, AbortSignal.timeout(withinMs)]);
	let leave = (): void => undefined;
	const found = await new Promise<readonly GitRepositorySummary[]>((resolve) => {
		ending.addEventListener('abort', () => resolve([]), { once: true });
		leave = git.subscribe((event) => {
			if (event.kind !== 'summary' || event.summary.repositories.length === 0) return;
			resolve(event.summary.repositories);
		});
	});
	leave();
	return found;
}

/**
 * The repository that holds the folder the files start at: the one whose top folder it is, or else
 * the innermost around it. Null where that folder lies in none and only has repositories below it.
 */
function repositoryHolding(found: readonly GitRepositorySummary[]): string | null {
	const own = found.find(({ kind }) => kind === 'root');
	if (own !== undefined) return own.repository;
	return found
		.filter(({ kind }) => kind === 'parent')
		.reduce<string | null>(
			(inner, { repository }) =>
				inner !== null && inner.length >= repository.length ? inner : repository,
			null,
		);
}

/** The innermost repository around a file or folder; null outside them all. */
function repositoryAround(repositories: readonly string[], path: string): string | null {
	return repositories
		.filter((each) => isFilePathWithin(path, each, looseRulesOf(each)))
		.reduce<string | null>(
			(inner, each) => (inner !== null && inner.length >= each.length ? inner : each),
			null,
		);
}

/** The repositories in the order to offer them: the innermost one around a file comes first. */
function startingAround(
	repositories: readonly string[],
	file: FileResource | null,
): readonly string[] {
	const around = file === null ? null : repositoryAround(repositories, file.path);
	return around === null
		? repositories
		: [around, ...repositories.filter((each) => each !== around)];
}

/** The history of a file or folder alone; null for the repository itself. */
function historyOf(path: string, repository: string): GitGraphAim | null {
	const rules = looseRulesOf(repository);
	const below = relativeFilePath(path, repository, rules).replaceAll(rules.separator, '/');
	return below === '' ? null : { kind: 'path', path: below };
}

/**
 * Open Git Graph, for the repository it is given, the one around a path, or the one of the files it
 * is given or the File Bar shows. Among several, a door asks only when it cannot know which is meant:
 * it is the one around the file open in front, where the door stands for the shown files alone; else
 * the one that holds the folder the files start at, whatever lies below it; else the one their
 * Workspace showed last; and only then the person picks, as VS Code's Git commands ask. With none a
 * card leads to Source Control, which says why and what to do.
 */
export function useWorkbenchOpenGitGraph({
	actionScope,
	fileOverlay: { activeFile, openEditor, typedRuntime },
	goTo,
	machineOf,
	notifications,
	quickInput,
	sessions,
	showSourceControl,
	storage,
	tabMachine,
	terminal,
	workspaceId,
}: UseWorkbenchOpenGitGraphOptions): void {
	const intl = useOrchbeeIntl();
	/** The machine that has the files, as the Server names it. */
	const machineOfFiles = useMemoizedFn(
		({ terminal: shownBy, workspaceId: id }: GitGraphFiles): string =>
			tabMachine(id, shownBy) ?? machineOf(id),
	);
	const show = useMemoizedFn(
		(
			repository: string,
			files: GitGraphFiles,
			aim: GitGraphAim | null,
			/** Whether the files show other repositories too, so that the tab's name says which this is. */
			several: boolean,
		) => {
			const { terminal: shownBy, workspaceId: id } = files;
			const machine = tabMachine(id, shownBy);
			writeOpenedRepository(
				storage,
				{ machine: machineOfFiles(files), workspaceId: id },
				repository,
			);
			const title = several
				? intl.formatMessage(gitGraphMessages.titleOf, {
						repository: filePathName(repository, looseRulesOf(repository)),
					})
				: undefined;
			openEditor(id, { kind: 'git-graph', repository, title }, false, {
				machine,
				terminal: shownBy ?? undefined,
			});
			if (aim === null) return;
			goTo({ machine: machine ?? machineOf(id), repository, workspaceId: id }, aim);
		},
	);
	/** Says that there is no repository to show, or none around the path asked for. */
	const tellNone = useMemoizedFn(async (path: string | null): Promise<void> => {
		const outcome = await notifications.notify({
			buttons: [intl.formatMessage(gitGraphMessages.openSourceControl)],
			message:
				path === null
					? intl.formatMessage(gitGraphMessages.openNone)
					: intl.formatMessage(gitGraphMessages.openOutside, {
							name: filePathName(path, looseRulesOf(path)),
						}),
			severity: 'info',
		});
		if (outcome.kind === 'chosen') showSourceControl();
	});
	/**
	 * The repository to show where the door names none: null where there is none, undefined where the
	 * person chose none. `shown` is a door that stands for the files the File Bar shows and nothing
	 * else, where the file open in front tells most.
	 */
	const choose = useMemoizedFn(
		async (
			found: readonly GitRepositorySummary[],
			files: GitGraphFiles,
			shown: boolean,
			signal: AbortSignal,
		): Promise<string | null | undefined> => {
			const repositories = found.map(({ repository }) => repository);
			if (repositories.length < 2) return repositories[0] ?? null;
			const inFront =
				shown && activeFile !== null ? repositoryAround(repositories, activeFile.path) : null;
			const last = readOpenedRepository(storage, {
				machine: machineOfFiles(files),
				workspaceId: files.workspaceId,
			});
			const known =
				inFront ??
				repositoryHolding(found) ??
				(last !== null && repositories.includes(last) ? last : null);
			if (known !== null) return known;
			const offered = startingAround(repositories, activeFile);
			const outcome = await quickInput.pick<string>({
				entries: offered.map((path) => ({
					description: path,
					icon: { kind: 'product', name: 'repo' },
					id: path,
					kind: 'item',
					label: filePathName(path, looseRulesOf(path)),
					value: path,
				})),
				matchOnDescription: true,
				placeholder: intl.formatMessage(gitGraphMessages.openPick),
				signal,
			});
			return outcome.kind === 'cancelled' ? undefined : outcome.value;
		},
	);
	const run = useMemoizedFn(
		async (
			context: ActionExecutionContext,
			input: OpenGitGraphInput,
		): Promise<ActionResult<void>> => {
			if (sessions === null || workspaceId === null) return SCOPE_CHANGED;
			const given = input !== undefined && 'repository' in input ? input : null;
			const around = input !== undefined && 'path' in input ? input.path : null;
			const files: GitGraphFiles = input ?? { terminal, workspaceId };
			const hold = sessions.hold(files.workspaceId, files.terminal);
			try {
				const found = await repositoriesOf(
					hold.session,
					context.signal,
					given === null ? FOUND_WITHIN_MS : NAMED_WITHIN_MS,
				);
				if (context.signal.aborted) return CANCELLED;
				const several = found.length > 1;
				if (given !== null) {
					const { commit, repository } = given;
					context.markCommitted();
					show(
						repository,
						files,
						commit === undefined ? null : { commit, kind: 'commit' },
						several,
					);
					return COMPLETED;
				}
				const repository =
					around === null
						? await choose(found, files, input === undefined, context.signal)
						: repositoryAround(
								found.map((each) => each.repository),
								around,
							);
				if (repository === undefined) return CANCELLED;
				context.markCommitted();
				if (repository === null) void tellNone(around);
				else
					show(repository, files, around === null ? null : historyOf(around, repository), several);
				return COMPLETED;
			} finally {
				hold.release();
			}
		},
	);
	const offered = sessions?.capabilities.has('files-graph') === true && workspaceId !== null;
	React.useEffect(() => {
		if (!offered) return undefined;
		const registration = typedRuntime.register(
			actionScope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: (input) => JSON.stringify(input ?? null),
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: { execute: run },
				id: GIT_GRAPH_ACTION_IDS.open,
				input: openGitGraphInput,
				keywords: KEYWORDS,
				title: gitGraphMessages.open,
			}),
		);
		return () => registration.dispose();
	}, [actionScope, offered, run, typedRuntime]);
}
