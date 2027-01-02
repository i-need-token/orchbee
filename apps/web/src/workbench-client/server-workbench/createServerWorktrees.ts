import { deriveProjectNameFromPath } from '../../project-workspace';
import type {
	WorkbenchLeftWorktrees,
	WorkbenchPanelTerminal,
	WorkbenchRepository,
	WorkbenchRepositorySurvey,
	WorkbenchWorktreeCommand,
	WorkbenchWorktreeDiscovery,
	WorkbenchWorktreeDiscoveryResult,
	WorkbenchWorktreeFailureCause,
	WorkbenchWorktreeFinding,
	WorkbenchWorktreeInUse,
	WorkbenchWorktreeMember,
	WorkbenchWorktreeOutcome,
	WorkbenchWorktreeRemoval,
	WorkbenchWorktreeRemovalFacts,
	WorkbenchWorktrees,
	WorkbenchWorktreeStoppedRemoval,
} from '../../workbench';
import {
	panelPresentations,
	parseWorkbenchRequest,
	sameDirectorySpelling,
	WORKBENCH_PROTOCOL_VERSION,
	type WorkbenchPanelNode,
	type WorkbenchResponse,
	type WorkbenchSnapshot,
	workspaceTerminalContexts,
	workspaceWorktrees,
} from '@orchbee/workbench-client-protocol';

import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import { readServerCurrentDirectory } from './readServerCurrentDirectory';
import {
	readServerRepositories,
	repositoriesFrom,
	type ServerRepositoriesScope,
} from './server-repositories';
import type { ServerWorkbenchAnswer, ServerWorkbenchSession } from './ServerWorkbenchSession';
import { shownPanelTerminalIsElsewhere } from './shown-panel-terminal';
import { DEFAULT_TERMINAL_GEOMETRY } from './workspace-launch';
import { worktreeDestination } from './worktreeDestination';

type WorktreeSession = Pick<ServerWorkbenchSession, 'ask' | 'snapshot'>;
type AskedRequest = Parameters<WorktreeSession['ask']>[0];
/** A Workspace source before the protocol admits it; every request is parsed before it is sent. */
type WorktreeSource =
	| { readonly kind: 'workspace'; readonly workspaceId: string }
	| { readonly kind: 'workspace-directory'; readonly path: string; readonly workspaceId: string };
type WorktreeOperationOutcome = Extract<
	WorkbenchResponse,
	{ readonly kind: 'workbench.worktree.operation.result' }
>['outcome'];
type WorktreeFoundListing = Extract<
	Extract<WorkbenchResponse, { readonly kind: 'workbench.worktree.query.result' }>['outcome'],
	{ readonly kind: 'found' }
>;
type WorktreeOperationStatus = Extract<
	WorktreeOperationOutcome,
	{ readonly kind: 'available' }
>['status'];
type WorktreeFailedStatus = Extract<WorktreeOperationStatus, { readonly kind: 'failed' }>;
type WorktreeOperationFailure = WorktreeFailedStatus['reason'];

type DiscoveryReading =
	| { readonly kind: 'discovered'; readonly discovery: WorkbenchWorktreeDiscovery }
	| {
			readonly kind: 'failed';
			readonly reason: Extract<
				WorkbenchWorktreeDiscoveryResult,
				{ readonly kind: 'failed' }
			>['reason'];
	  };

type CreateCommand = Extract<WorkbenchWorktreeCommand, { readonly kind: 'create' }>;
type OpenCommand = Extract<WorkbenchWorktreeCommand, { readonly kind: 'open' }>;
type RemoveCommand = Extract<WorkbenchWorktreeCommand, { readonly kind: 'remove' }>;
type DeleteCommand = Extract<WorkbenchWorktreeCommand, { readonly kind: 'delete' }>;

/** Told what a command finds out while it runs. */
type OnFinding = ((finding: WorkbenchWorktreeFinding) => void) | undefined;

/** What a settled operation must report to be the one this Client asked for. */
type Expectation =
	| { readonly kind: 'opened'; readonly path: string | null }
	| {
			/**
			 * The branches it was asked to delete, each with the worktree that has it checked out; null for
			 * the one at `path`.
			 */
			readonly branches: readonly { readonly branch: string; readonly path: string | null }[];
			readonly kind: 'removed';
			readonly path: string;
			/** Null where no Workspace had it. */
			readonly workspaceId: string | null;
	  };

interface FollowedOperation {
	readonly attempt: number;
	readonly expectation: Expectation;
	readonly operationId: string;
}

/** A removal kept for Resume: the operation to continue, why it stopped, and its Workspace. */
interface StoppedOperation {
	readonly cause: WorkbenchWorktreeFailureCause;
	readonly operation: FollowedOperation;
	readonly workspaceId: string;
}

/** The worktrees of one Workspace, as what may be done with them names them. */
type OwnWorktrees = Omit<WorkbenchWorktreeRemoval, 'terminalCount'>;

/** The native Clients' discovery deadline, which covers the directory sample and Git's answers. */
const DISCOVERY_MILLISECONDS = 10_000;
/** Longer than the Server's own budget for the read, so its answer names why it gave up. */
const REMOVAL_FACTS_MILLISECONDS = 8_000;
const CONFIGURATION_MILLISECONDS = 5_000;
/** The carrier's response budget for a request that starts or resumes an operation. */
const START_MILLISECONDS = 20_000;
/**
 * How long an operation may go without an answer before its outcome counts as unknown, as in the TUI.
 * Each answer that it still runs, which a checkout of many files gives for minutes, begins this anew.
 */
const OPERATION_MILLISECONDS = 120_000;
const FIRST_READ_MILLISECONDS = 250;
const LAST_READ_MILLISECONDS = 500;
const MAXIMUM_OPERATION_ATTEMPTS = 64;
/** Stopped removals kept for Resume; one person rarely leaves more than one behind. */
const MAXIMUM_STOPPED_REMOVALS = 16;

function delay(milliseconds: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/** Values the Client relays can fall outside what the protocol admits, which is a refusal. */
function readRequest(input: Readonly<Record<string, unknown>>): AskedRequest | null {
	try {
		return parseWorkbenchRequest(input);
	} catch {
		return null;
	}
}

function shortBranch(branch: string | null): string | null {
	return branch?.replace(/^refs\/heads\//u, '') ?? null;
}

function primaryDirectory(
	snapshot: WorkbenchSnapshot,
	workspaceId: string,
): WorkbenchSnapshot['navigation']['directories'][number] | null {
	const workspace = snapshot.navigation.workspaces.find(
		(candidate) => candidate.workspaceId === workspaceId,
	);
	return (
		snapshot.navigation.directories.find(
			(directory) => directory.directoryId === workspace?.primaryDirectoryId,
		) ?? null
	);
}

function boundTerminals(node: WorkbenchPanelNode): number {
	if (node.kind === 'split') {
		return node.children.reduce((count, child) => count + boundTerminals(child.node), 0);
	}
	return panelPresentations(node).filter((presentation) => presentation.binding !== null).length;
}

/**
 * Discoveries and their commands meet on the source they read: the Workspace, one Panel's terminal, or
 * a folder.
 */
function sourceKey(
	workspaceId: string,
	panel: WorkbenchPanelTerminal | undefined,
	directory: string | undefined,
): string {
	if (directory !== undefined) return `${workspaceId}//${directory}`;
	return panel === undefined
		? workspaceId
		: `${workspaceId}/${panel.panelId}/${panel.presentationId}`;
}

/**
 * Where the TUI reads a Workspace's repository: where its terminal stands when that differs from the
 * Workspace directory, otherwise the Workspace itself. Without a sample, only a Workspace with a
 * directory has a source.
 */
function workspaceSource(
	snapshot: WorkbenchSnapshot,
	workspaceId: string,
	observed: string | null,
): WorktreeSource | null {
	const directory = primaryDirectory(snapshot, workspaceId);
	if (
		observed !== null &&
		(directory === null || !sameDirectorySpelling(directory.path, observed))
	) {
		return { kind: 'workspace-directory', path: observed, workspaceId };
	}
	return directory === null && observed === null ? null : { kind: 'workspace', workspaceId };
}

/** The folder right above a repository's main checkout; null where it lies in none. */
function folderAbove(path: string): string | null {
	const text = path.replace(/[\\/]+$/u, '');
	const cut = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'));
	return cut <= 0 ? null : text.slice(0, cut);
}

function terminalCount(snapshot: WorkbenchSnapshot, workspaceId: string): number {
	const workspace = snapshot.navigation.workspaces.find(
		(candidate) => candidate.workspaceId === workspaceId,
	);
	const areas = new Set(workspace === undefined ? [] : workspaceTerminalContexts(workspace));
	return snapshot.terminalContexts
		.filter(({ terminalContextId }) => areas.has(terminalContextId))
		.flatMap(({ tabs }) => tabs)
		.reduce((count, tab) => count + boundTerminals(tab.root), 0);
}

/**
 * What is at `path` where Git lists it as a linked checkout that belongs to `workspaceId`, or for
 * null to no Workspace, or as the folder that holds such checkouts of several repositories.
 */
function ownWorktrees(
	path: string,
	workspaceId: string | null,
	{ repositories, together }: WorkbenchRepositorySurvey,
): OwnWorktrees | null {
	const worktrees = workspaceWorktrees(repositories, path);
	// A Session that knows one worktree at a time removes none from a folder that holds them.
	if (worktrees === null || (worktrees.together && !together)) return null;
	const members: WorkbenchWorktreeMember[] = [];
	for (const [repository, checkout] of worktrees.members) {
		const found = repositories[repository];
		const worktree = found?.checkouts[checkout];
		if (found === undefined || worktree === undefined) return null;
		const { workspaces } = worktree;
		if (
			workspaceId === null
				? workspaces.length > 0
				: !workspaces.some((workspace) => workspace.workspaceId === workspaceId)
		) {
			return null;
		}
		members.push({ branch: worktree.branch, name: found.name, path: worktree.path });
	}
	return { branch: worktrees.branch, ...(worktrees.together ? { members } : {}), path };
}

/** What closing the Workspace may remove; the TUI offers removal under the same proof. */
function removalTarget(
	snapshot: WorkbenchSnapshot,
	workspaceId: string,
	survey: WorkbenchRepositorySurvey,
): WorkbenchWorktreeRemoval | null {
	const path = primaryDirectory(snapshot, workspaceId)?.path;
	const own = path === undefined ? null : ownWorktrees(path, workspaceId, survey);
	return own === null ? null : { ...own, terminalCount: terminalCount(snapshot, workspaceId) };
}

/** Whether a removal names the worktrees that are in the Workspace's folder now, each once. */
function namesMembers(
	named: readonly { readonly path: string }[] | undefined,
	members: readonly WorkbenchWorktreeMember[] | undefined,
): boolean {
	if (named === undefined || members === undefined) return named === members;
	return (
		named.length === members.length &&
		members.every((member) => named.some(({ path }) => sameDirectorySpelling(path, member.path)))
	);
}

/** The one repository that an earlier Session lists, in the form of several. */
function listedRepository(listing: WorktreeFoundListing): WorkbenchRepository {
	const { checkoutPath, commonDirectory, repositoryRoot } = listing.source;
	return {
		base: null,
		branches: [],
		checkouts: listing.entries
			.filter(({ checkout }) => !checkout.bare)
			.map(({ checkout, linked, workspaces }) => ({
				branch: shortBranch(checkout.branch),
				linked,
				missing: checkout.prunable,
				path: checkout.worktreePath,
				workspaces: workspaces.map(({ workspaceId }) => ({ workspaceId })),
			})),
		commonDirectory,
		directory: checkoutPath,
		moreBranches: false,
		name: deriveProjectNameFromPath(repositoryRoot),
		root: repositoryRoot,
		stoodIn: true,
	};
}

function failureCause(reason: WorktreeOperationFailure): WorkbenchWorktreeFailureCause {
	if (reason.kind === 'git') {
		switch (reason.error) {
			case 'checkout-not-found':
				return 'checkout-not-found';
			case 'dirty':
				return 'dirty';
			case 'git-failed':
				return 'git-failed';
			case 'io':
				return 'directory-in-use';
			case 'main-checkout':
				return 'main-checkout';
			default:
				return 'git';
		}
	}
	switch (reason.kind) {
		case 'launch-request-too-large':
			return reason.kind;
		case 'branch-checked-out':
		case 'checkout-in-use':
		case 'close-incomplete':
		case 'folder-taken':
		case 'session-stopping':
		case 'source-changed':
		case 'unsupported':
			return reason.kind;
		case 'file-in-use':
			return 'directory-in-use';
		case 'worker-busy':
		case 'worker-capacity':
		case 'worker-unavailable':
			return 'worker-unavailable';
		default:
			return 'internal';
	}
}

function whatIsInUse(reason: WorktreeOperationFailure): {
	readonly inUse?: WorkbenchWorktreeInUse;
} {
	return reason.kind === 'file-in-use'
		? { inUse: { path: reason.path, program: reason.program } }
		: {};
}

/** The characters of Git's reason a notice shows, at the most. */
const MAXIMUM_GIT_REASON_LENGTH = 300;

/** The first line of Git's output that names an error, which its progress and hints surround. */
function whyGitRefused(reason: WorktreeOperationFailure): { readonly gitReason?: string } {
	if (reason.kind !== 'git') return {};
	const output = new TextDecoder().decode(Uint8Array.from(reason.diagnostics));
	const gitReason = /^(?:error|fatal): (.*\S)/mu.exec(output)?.[1];
	if (gitReason === undefined) return {};
	return { gitReason: gitReason.replaceAll(/\p{Cc}/gu, ' ').slice(0, MAXIMUM_GIT_REASON_LENGTH) };
}

/** The place a failure is about, and the repository it stopped at where it has several. */
function whereItStopped({ progress, reason }: WorktreeFailedStatus): {
	readonly path?: string;
	readonly repository?: string;
} {
	return {
		...(reason.kind === 'branch-checked-out' || reason.kind === 'folder-taken'
			? { path: reason.path }
			: {}),
		...(progress.repository === undefined ? {} : { repository: progress.repository }),
	};
}

function failed(cause: WorkbenchWorktreeFailureCause): WorkbenchWorktreeOutcome {
	return { kind: 'failed', cause, resumable: null };
}

interface ServerWorktreesOptions {
	/**
	 * The Session's handshake answer lists `worktree-sets`, so it finds every repository in reach with
	 * its branches, and makes, opens and removes the worktrees of several at once. Elsewhere this
	 * window lists the checkouts of the one repository that a source stands in.
	 */
	readonly findsRepositories?: boolean;
	/**
	 * The Session's handshake answer lists `worktrees-path`, so the Server places a create without a
	 * path by its `worktrees.path` rule; any other Session's configuration may name a folder this
	 * window places the create under itself, as that release's Clients did.
	 */
	readonly placesByRule?: boolean;
	/**
	 * The answer lists `worktree-branch-removal`, so a removal can read what it would discard and
	 * delete the branch; elsewhere it reads nothing and keeps the branch.
	 */
	readonly readsRemovalFacts?: boolean;
}

/**
 * The Git Worktree port of one Server Session. Discovery and operations use the native Clients'
 * requests and rules, so every Client offers, starts and follows the same operations.
 */
export function createServerWorktrees(
	session: WorktreeSession,
	{
		findsRepositories = false,
		placesByRule = false,
		readsRemovalFacts = false,
	}: ServerWorktreesOptions = {},
): WorkbenchWorktrees {
	/** The latest discovery of each source, which its commands act on. */
	const discoveries = new Map<string, WorkbenchWorktreeDiscovery>();
	const readings = new Map<string, number>();
	/** Oldest first, so the newest of a Workspace is the last one listed. */
	const stoppedRemovals = new Map<string, StoppedOperation>();

	function stop(stopped: StoppedOperation): void {
		const { operationId } = stopped.operation;
		stoppedRemovals.delete(operationId);
		stoppedRemovals.set(operationId, stopped);
		for (const kept of stoppedRemovals.keys()) {
			if (stoppedRemovals.size <= MAXIMUM_STOPPED_REMOVALS) break;
			stoppedRemovals.delete(kept);
		}
	}

	function stoppedRemovalOf(workspaceId: string): WorkbenchWorktreeStoppedRemoval | null {
		let latest: StoppedOperation | null = null;
		for (const stopped of stoppedRemovals.values()) {
			if (stopped.workspaceId === workspaceId) latest = stopped;
		}
		return latest === null
			? null
			: { cause: latest.cause, operationId: latest.operation.operationId };
	}

	/** What a settled answer means, or null while the operation is still running. */
	function settled(
		outcome: WorktreeOperationOutcome,
		operation: FollowedOperation,
		decisive: boolean,
	): WorkbenchWorktreeOutcome | null {
		switch (outcome.kind) {
			case 'not-found':
				return { kind: 'unknown', operationId: operation.operationId };
			case 'conflict':
				return failed('internal');
			case 'denied':
				return failed('denied');
			case 'unavailable':
				// A read the Server could not serve now says nothing about the operation itself.
				if (!decisive) return null;
				if (outcome.reason === 'unsupported' || outcome.reason === 'page-unsaved') {
					return failed(outcome.reason);
				}
				return failed(
					outcome.reason === 'source-unavailable' ? 'source-changed' : 'worker-unavailable',
				);
			case 'available':
				break;
		}
		if (outcome.attempt !== operation.attempt) return null;
		const { expectation } = operation;
		const status = outcome.status;
		switch (status.kind) {
			case 'pending':
				return null;
			case 'opened':
				// Git names the checkout in its own spelling.
				return expectation.kind === 'opened' &&
					(expectation.path === null ||
						sameDirectorySpelling(expectation.path, status.checkout.path))
					? { kind: 'opened', workspaceId: status.workspaceId }
					: failed('source-changed');
			case 'deleted':
			case 'removed':
				return expectation.kind === 'removed' &&
					sameDirectorySpelling(expectation.path, status.path) &&
					expectation.workspaceId === (status.kind === 'removed' ? status.workspaceId : null)
					? {
							branches: expectation.branches.flatMap(({ branch, path }) => {
								const deletion =
									path === null
										? status.branch
										: status.members?.find((member) => sameDirectorySpelling(member.path, path))
												?.branch;
								return deletion === undefined ? [] : [{ branch, outcome: deletion.kind }];
							}),
							folderKept: status.folderKept === true,
							kind: 'removed',
						}
					: failed('source-changed');
			case 'failed': {
				if (
					status.reason.kind === 'physical-unknown' ||
					status.reason.kind === 'transport-unknown'
				) {
					return { kind: 'unknown', operationId: operation.operationId };
				}
				const reason =
					status.progress.restoration?.failure?.kind === 'launch-request-too-large'
						? status.progress.restoration.failure
						: status.reason;
				const failure = {
					kind: 'failed',
					cause: failureCause(reason),
					...whatIsInUse(reason),
					...whyGitRefused(reason),
					...whereItStopped(status),
				} as const;
				if (
					expectation.kind !== 'removed' ||
					// What no Workspace has is asked about again rather than resumed.
					expectation.workspaceId === null ||
					!status.resumable ||
					outcome.attempt >= MAXIMUM_OPERATION_ATTEMPTS ||
					(status.progress.restoration?.unknown ?? 0) !== 0 ||
					// Nothing closed, or the Workspace got its terminals back, where the person may have
					// worked since: a new removal asks with what is there then in view.
					status.progress.workspace.kind === 'open'
				) {
					return { ...failure, resumable: null };
				}
				const { cause } = failure;
				stop({ cause, operation, workspaceId: expectation.workspaceId });
				return { ...failure, resumable: { cause, operationId: operation.operationId } };
			}
		}
	}

	async function read(operationId: string, milliseconds: number): Promise<ServerWorkbenchAnswer> {
		const request = readRequest({
			kind: 'workbench.worktree.operation',
			protocolVersion: WORKBENCH_PROTOCOL_VERSION,
			requestId: createWorkbenchRequestId(),
			sessionId: session.snapshot.sessionId,
			action: { kind: 'read', operationId },
		});
		return request === null ? { kind: 'not-submitted' } : session.ask(request, milliseconds);
	}

	/**
	 * Follows an operation from the answer that started it, reading at the TUI's backoff until it
	 * settles. A started operation is never started again, so what cannot be observed is unknown.
	 */
	async function follow(
		operation: FollowedOperation,
		started: ServerWorkbenchAnswer,
		onFinding: OnFinding,
	): Promise<WorkbenchWorktreeOutcome> {
		if (started.kind === 'not-submitted') return failed('not-submitted');
		let lost = performance.now() + OPERATION_MILLISECONDS;
		let answer: ServerWorkbenchAnswer = started;
		let told = false;
		let decisive = true;
		let wait = FIRST_READ_MILLISECONDS;
		for (;;) {
			if (
				answer.kind === 'answered' &&
				answer.response.kind === 'workbench.worktree.operation.result' &&
				answer.response.operationId === operation.operationId
			) {
				const { outcome } = answer.response;
				const result = settled(outcome, operation, decisive);
				if (result !== null) return result;
				if (
					outcome.kind === 'available' &&
					outcome.attempt === operation.attempt &&
					outcome.status.kind === 'pending'
				) {
					lost = performance.now() + OPERATION_MILLISECONDS;
					const { files = null, repository = null } = outcome.status.progress;
					const tells = files !== null || repository !== null;
					if (tells || told) onFinding?.({ files, repository });
					told = tells;
				}
			}
			// Asked again before it counts as lost, however long the computer slept meanwhile.
			if (performance.now() >= lost) return { kind: 'unknown', operationId: operation.operationId };
			await delay(wait);
			wait = Math.min(wait * 2, LAST_READ_MILLISECONDS);
			decisive = false;
			answer = await read(operation.operationId, START_MILLISECONDS);
		}
	}

	async function start(
		action: Readonly<Record<string, unknown>>,
		operation: FollowedOperation,
		onFinding: OnFinding,
	): Promise<WorkbenchWorktreeOutcome> {
		const request = readRequest({
			kind: 'workbench.worktree.operation',
			protocolVersion: WORKBENCH_PROTOCOL_VERSION,
			requestId: createWorkbenchRequestId(),
			sessionId: session.snapshot.sessionId,
			action,
		});
		if (request === null) return failed('internal');
		return follow(operation, await session.ask(request, START_MILLISECONDS), onFinding);
	}

	/** The folder an earlier Server's sealed `worktreesDirectory` names; null where it names none. */
	async function worktreesDirectory(): Promise<{ readonly root: string | null } | null> {
		const requestId = createWorkbenchRequestId();
		const request = readRequest({
			kind: 'workbench.configuration',
			protocolVersion: WORKBENCH_PROTOCOL_VERSION,
			requestId,
			sessionId: session.snapshot.sessionId,
			action: 'current',
		});
		if (request === null) return null;
		const answer = await session.ask(request, CONFIGURATION_MILLISECONDS);
		if (
			answer.kind !== 'answered' ||
			answer.response.kind !== 'workbench.configuration.result' ||
			answer.response.requestId !== requestId ||
			answer.response.outcome.kind === 'failed'
		) {
			return null;
		}
		return { root: answer.response.outcome.snapshot.worktreesDirectory ?? null };
	}

	async function resume(
		stoppedId: string,
		onFinding: OnFinding,
	): Promise<WorkbenchWorktreeOutcome> {
		const stopped = stoppedRemovals.get(stoppedId);
		if (stopped === undefined) return failed('source-changed');
		const { operation } = stopped;
		const outcome = await start(
			{ kind: 'resume', operationId: operation.operationId, expectedAttempt: operation.attempt },
			{ ...operation, attempt: operation.attempt + 1 },
			onFinding,
		);
		// A Resume that never left keeps the removal resumable; any other end replaced or retired it.
		if (
			!(outcome.kind === 'failed' && outcome.cause === 'not-submitted') &&
			(outcome.kind !== 'failed' || outcome.resumable === null)
		) {
			stoppedRemovals.delete(stoppedId);
		}
		return outcome;
	}

	/** What a creation and an opening from `repository` of a discovery's both say. */
	function launchFrom(workspaceId: string, repository: { readonly directory: string }) {
		return {
			source: { kind: 'workspace-directory', path: repository.directory, workspaceId },
			geometry: DEFAULT_TERMINAL_GEOMETRY,
			trustRepository: false,
		} as const;
	}

	async function create(
		{ agentStart, branch, repositories, together, workspaceId, ...command }: CreateCommand,
		onFinding: OnFinding,
	): Promise<WorkbenchWorktreeOutcome> {
		const [first, ...others] = repositories;
		if (first === undefined) return failed('source-changed');
		// Only a Session that finds several repositories knows how to make worktrees in them at once.
		if (together ? !findsRepositories : others.length > 0) return failed('unsupported');
		const operationId = createWorkbenchRequestId();
		onFinding?.({
			projectFolder: together ? (folderAbove(first.root) ?? first.root) : first.root,
		});
		// Without an exact path the Server places the checkout by the Session's `worktrees.path`, or an
		// earlier Server's configured folder takes it, just as CLI --path wins over it.
		let { path } = command;
		if (path === undefined && !placesByRule) {
			const configured = await worktreesDirectory();
			if (configured === null) return failed('configuration-unavailable');
			if (configured.root !== null) {
				const destination = worktreeDestination(configured.root, first.root, branch);
				if (destination === null) return failed('internal');
				path = destination;
			}
		}
		return start(
			{
				kind: 'start',
				operationId,
				projectId: null,
				intent: {
					kind: 'create',
					...launchFrom(workspaceId, first),
					...(agentStart === undefined ? {} : { agentStart }),
					branch,
					...(together
						? {
								repositories: repositories.map(({ base, directory }) => ({
									...(base === undefined ? {} : { base }),
									directory,
								})),
							}
						: {}),
					...(together || first.base === undefined ? {} : { base: first.base }),
					...(path === undefined ? {} : { path }),
				},
			},
			{ attempt: 1, expectation: { kind: 'opened', path: null }, operationId },
			onFinding,
		);
	}

	async function open(
		{ directory, panel, path, workspaceId }: OpenCommand,
		onFinding: OnFinding,
	): Promise<WorkbenchWorktreeOutcome> {
		let discovery = discoveries.get(sourceKey(workspaceId, panel, directory));
		if (directory !== undefined) {
			// The person was shown nothing of the folder, so the command reads Git there first.
			const reading = await discoverSource(workspaceId, panel, directory);
			if (reading.kind === 'failed') {
				return failed(
					reading.reason === 'not-repository' ? 'not-repository' : 'listing-unavailable',
				);
			}
			({ discovery } = reading);
		}
		for (const repository of discovery?.survey.repositories ?? []) {
			const checkout = repository.checkouts.find((each) => sameDirectorySpelling(each.path, path));
			if (checkout === undefined) continue;
			const operationId = createWorkbenchRequestId();
			onFinding?.({ projectFolder: repository.root });
			return start(
				{
					kind: 'start',
					operationId,
					projectId: null,
					intent: {
						kind: 'open',
						...launchFrom(workspaceId, repository),
						selector: { kind: 'path', path: checkout.path },
					},
				},
				{ attempt: 1, expectation: { kind: 'opened', path: checkout.path }, operationId },
				onFinding,
			);
		}
		return failed('source-changed');
	}

	/** What a removal and a deletion both say of the worktrees and their branches. */
	function removedWorktrees({ deleteBranch, force, members, path }: DeleteCommand | RemoveCommand) {
		return {
			branches: (members ?? [{ deleteBranch, path: null }]).flatMap(
				({ deleteBranch: deletion, path: worktree }) =>
					deletion === undefined ? [] : [{ branch: deletion.branch, path: worktree }],
			),
			intent: {
				...(deleteBranch === undefined ? {} : { deleteBranch }),
				force: force === true,
				...(members === undefined
					? {}
					: {
							members: members.map(({ deleteBranch: deletion, path: worktree }) => ({
								...(deletion === undefined ? {} : { deleteBranch: deletion }),
								path: worktree,
							})),
						}),
				trustRepository: false,
			},
			path,
		};
	}

	async function remove(
		command: RemoveCommand,
		onFinding: OnFinding,
	): Promise<WorkbenchWorktreeOutcome> {
		const { members, workspaceId } = command;
		const removal =
			discoveries.get(sourceKey(workspaceId, undefined, command.directory))?.removal ?? null;
		const directory = primaryDirectory(session.snapshot, workspaceId);
		// What the person confirmed must still be what Git offered and what the Workspace stands in.
		if (
			removal === null ||
			directory === null ||
			!sameDirectorySpelling(removal.path, command.path) ||
			!sameDirectorySpelling(directory.path, removal.path) ||
			!namesMembers(members, removal.members)
		) {
			return failed('source-changed');
		}
		const { branches, intent } = removedWorktrees(command);
		// Only a Session that reads removal facts knows the branch field.
		if (branches.length > 0 && !readsRemovalFacts) return failed('unsupported');
		const operationId = createWorkbenchRequestId();
		return start(
			{
				kind: 'start',
				operationId,
				projectId: null,
				intent: {
					...intent,
					kind: 'remove',
					workspaceId,
					...(command.leaveConfirmed === true ? { leaveConfirmed: true } : {}),
				},
			},
			{
				attempt: 1,
				expectation: { branches, kind: 'removed', path: removal.path, workspaceId },
				operationId,
			},
			onFinding,
		);
	}

	/** The Session refuses it where a Workspace has one of the worktrees meanwhile. */
	async function deleteLeft(
		command: DeleteCommand,
		onFinding: OnFinding,
	): Promise<WorkbenchWorktreeOutcome> {
		// Only a Session that finds several repositories deletes what no Workspace has.
		if (!findsRepositories) return failed('unsupported');
		const { branches, intent, path } = removedWorktrees(command);
		const operationId = createWorkbenchRequestId();
		return start(
			{
				kind: 'start',
				operationId,
				projectId: null,
				intent: { ...intent, kind: 'delete', path },
			},
			{
				attempt: 1,
				expectation: { branches, kind: 'removed', path, workspaceId: null },
				operationId,
			},
			onFinding,
		);
	}

	async function run(
		command: WorkbenchWorktreeCommand,
		onFinding?: OnFinding,
	): Promise<WorkbenchWorktreeOutcome> {
		switch (command.kind) {
			case 'create':
				return create(command, onFinding);
			case 'delete':
				return deleteLeft(command, onFinding);
			case 'open':
				return open(command, onFinding);
			case 'remove':
				return remove(command, onFinding);
			case 'resume':
				return resume(command.operationId, onFinding);
		}
	}

	/** Where the Workspace's first terminal stands as the Session last said, else its own directory. */
	function standing(workspaceId: string): string | null {
		const { snapshot } = session;
		const workspace = snapshot.navigation.workspaces.find(
			(candidate) => candidate.workspaceId === workspaceId,
		);
		return workspace?.terminalDirectory ?? primaryDirectory(snapshot, workspaceId)?.path ?? null;
	}

	function find(
		scope: ServerRepositoriesScope,
		source: string,
		branchesLike?: string,
	): Promise<WorkbenchRepositorySurvey | null> {
		return findsRepositories
			? readServerRepositories(session, {
					branchesLike,
					milliseconds: DISCOVERY_MILLISECONDS,
					scope,
					source,
				})
			: Promise.resolve(null);
	}

	/** The repositories in reach of a source; null where the Session cannot say. */
	async function survey(
		workspaceId: string,
		panel: WorkbenchPanelTerminal | undefined,
		directory: string | undefined,
		branchesLike?: string,
	): Promise<WorkbenchRepositorySurvey | null> {
		if (!findsRepositories) return null;
		if (directory !== undefined) {
			return find({ kind: 'directory', path: directory }, directory, branchesLike);
		}
		const around = find(
			{ kind: 'workspace', workspaceId },
			standing(workspaceId) ?? '',
			branchesLike,
		);
		// The folder of a terminal on another machine says nothing of this computer's.
		if (
			panel === undefined ||
			shownPanelTerminalIsElsewhere(session.snapshot, workspaceId, panel)
		) {
			return around;
		}
		const shown = await readServerCurrentDirectory(session, workspaceId, panel);
		if (shown === null) return null;
		const [here, project] = await Promise.all([
			find({ kind: 'directory', path: shown.directory }, shown.directory, branchesLike),
			around,
		]);
		return here === null ? null : repositoriesFrom(here, project);
	}

	/** What a Session without `worktree-sets` lists: the checkouts of the source's repository. */
	async function listCheckouts(
		workspaceId: string,
		panel: WorkbenchPanelTerminal | undefined,
		directory: string | undefined,
		deadline: number,
	): Promise<DiscoveryReading> {
		const unavailable: DiscoveryReading = { kind: 'failed', reason: 'unavailable' };
		const observed =
			directory ??
			(await readServerCurrentDirectory(session, workspaceId, panel))?.directory ??
			null;
		const source = workspaceSource(session.snapshot, workspaceId, observed);
		const remaining = deadline - performance.now();
		if (source === null || remaining <= 0) return unavailable;
		const requestId = createWorkbenchRequestId();
		const request = readRequest({
			kind: 'workbench.worktree.query',
			protocolVersion: WORKBENCH_PROTOCOL_VERSION,
			requestId,
			sessionId: session.snapshot.sessionId,
			source,
			trustRepository: false,
		});
		if (request === null) return unavailable;
		const answer = await session.ask(request, remaining);
		if (
			answer.kind !== 'answered' ||
			answer.response.kind !== 'workbench.worktree.query.result' ||
			answer.response.requestId !== requestId
		) {
			return unavailable;
		}
		const listing = answer.response.outcome;
		if (listing.kind === 'failed') {
			// Only a failed probe tells the person something to act on: there is no repository it trusts.
			return listing.reason.kind === 'git-failed' && listing.reason.stage === 'probe'
				? { kind: 'failed', reason: 'not-repository' }
				: unavailable;
		}
		const listed: WorkbenchRepositorySurvey = {
			groupName: null,
			repositories: [listedRepository(listing)],
			source: listing.source.requestedPath,
			together: false,
		};
		const own = primaryDirectory(session.snapshot, workspaceId);
		return {
			kind: 'discovered',
			discovery: {
				removal:
					own?.workerId === listing.workerId
						? removalTarget(session.snapshot, workspaceId, listed)
						: null,
				survey: listed,
				workspaceId,
			},
		};
	}

	async function readSource(
		workspaceId: string,
		panel: WorkbenchPanelTerminal | undefined,
		directory: string | undefined,
	): Promise<DiscoveryReading> {
		const deadline = performance.now() + DISCOVERY_MILLISECONDS;
		const found = await survey(workspaceId, panel, directory);
		// A Session that cannot say, as for a Workspace on another machine, still lists what it can.
		if (found === null) return listCheckouts(workspaceId, panel, directory, deadline);
		if (found.repositories.length === 0) return { kind: 'failed', reason: 'not-repository' };
		return {
			kind: 'discovered',
			discovery: {
				removal: removalTarget(session.snapshot, workspaceId, found),
				survey: found,
				workspaceId,
			},
		};
	}

	async function discoverSource(
		workspaceId: string,
		panel: WorkbenchPanelTerminal | undefined,
		directory: string | undefined,
	): Promise<DiscoveryReading> {
		const key = sourceKey(workspaceId, panel, directory);
		const reading = (readings.get(key) ?? 0) + 1;
		readings.set(key, reading);
		const result = await readSource(workspaceId, panel, directory);
		// Only the newest read speaks for the source, as only it reaches the menu or picker.
		if (readings.get(key) === reading) {
			if (result.kind === 'discovered') discoveries.set(key, result.discovery);
			else discoveries.delete(key);
		}
		return result;
	}

	function leftBy(workspaceId: string): () => Promise<WorkbenchLeftWorktrees | null> {
		const { snapshot } = session;
		const workspace = snapshot.navigation.workspaces.find(
			(candidate) => candidate.workspaceId === workspaceId,
		);
		const directory = primaryDirectory(snapshot, workspaceId);
		return async () => {
			// Git is read on this computer alone.
			if (workspace === undefined || directory === null || directory.machine !== undefined) {
				return null;
			}
			const { path } = directory;
			const found = await find({ kind: 'directory', path }, path);
			const own = found === null ? null : ownWorktrees(path, null, found);
			return own === null
				? null
				: {
						...own,
						name: workspace.label,
						named: workspace.automaticLabel !== true,
						projectId: workspace.projectId,
					};
		};
	}

	async function removalFacts(
		workspaceId: string | null,
		checkout?: string,
	): Promise<WorkbenchWorktreeRemovalFacts | null> {
		if (!readsRemovalFacts || (checkout !== undefined && !findsRepositories)) return null;
		const requestId = createWorkbenchRequestId();
		const request = readRequest({
			kind: 'workbench.worktree-removal-facts',
			protocolVersion: WORKBENCH_PROTOCOL_VERSION,
			requestId,
			sessionId: session.snapshot.sessionId,
			...(workspaceId === null ? {} : { workspaceId }),
			...(checkout === undefined ? {} : { checkout }),
		});
		if (request === null) return null;
		const answer = await session.ask(request, REMOVAL_FACTS_MILLISECONDS);
		if (
			answer.kind !== 'answered' ||
			answer.response.kind !== 'workbench.worktree-removal-facts.result' ||
			answer.response.requestId !== requestId ||
			answer.response.outcome.kind !== 'observed'
		) {
			return null;
		}
		const { branch, uncommitted } = answer.response.outcome;
		return {
			branch:
				branch === undefined
					? null
					: {
							deletable: branch.deletable,
							merged: branch.merged,
							name: branch.name,
							target: branch.target,
							tip: branch.tip,
							uniqueCommits: branch.uniqueCommits,
						},
			uncommitted,
		};
	}

	return {
		branches: (workspaceId, text, panel) => survey(workspaceId, panel, undefined, text),
		async discover(
			workspaceId: string,
			panel?: WorkbenchPanelTerminal,
			directory?: string,
		): Promise<WorkbenchWorktreeDiscoveryResult> {
			const result = await discoverSource(workspaceId, panel, directory);
			const stoppedRemoval = stoppedRemovalOf(workspaceId);
			return { ...result, stoppedRemoval };
		},
		known: (workspaceId) =>
			discoveries.get(sourceKey(workspaceId, undefined, undefined))?.survey ?? null,
		leftBy,
		removalFacts,
		repositoriesIn: (directory) => find({ kind: 'directory', path: directory }, directory),
		run,
	};
}
