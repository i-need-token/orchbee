import type {
	WorkbenchPanelTerminal,
	WorkbenchWorktreeCommand,
	WorkbenchWorktreeDiscovery,
	WorkbenchWorktreeDiscoveryResult,
	WorkbenchWorktreeFailureCause,
	WorkbenchWorktreeFinding,
	WorkbenchWorktreeInUse,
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
} from '@orchbee/workbench-client-protocol';

import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import { readServerCurrentDirectory } from './readServerCurrentDirectory';
import type { ServerWorkbenchAnswer, ServerWorkbenchSession } from './ServerWorkbenchSession';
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
type WorktreeOperationFailure = Extract<
	Extract<WorktreeOperationOutcome, { readonly kind: 'available' }>['status'],
	{ readonly kind: 'failed' }
>['reason'];

/** What a discovery reported, with the source it read and the repository it found. */
interface DiscoveryFacts {
	readonly discovery: WorkbenchWorktreeDiscovery;
	readonly repositoryRoot: string;
	readonly source: WorktreeSource;
	/** The checkout that holds the source, which the discovery does not offer. */
	readonly sourceCheckout: string;
}

type DiscoveryReading =
	| { readonly kind: 'discovered'; readonly facts: DiscoveryFacts }
	| {
			readonly kind: 'failed';
			readonly reason: Extract<
				WorkbenchWorktreeDiscoveryResult,
				{ readonly kind: 'failed' }
			>['reason'];
	  };

/** Told what a command finds out while it runs. */
type OnFinding = ((finding: WorkbenchWorktreeFinding) => void) | undefined;

/** What a settled operation must report to be the one this Client asked for. */
type Expectation =
	| { readonly kind: 'opened'; readonly path: string | null }
	| { readonly kind: 'removed'; readonly path: string; readonly workspaceId: string };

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

/** The native Clients' discovery deadline, which covers the directory sample and Git's listing. */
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
const LAST_READ_MILLISECONDS = 2_000;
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

/**
 * The Workspace's own directory when Git lists it as a linked, non-bare checkout associated with this
 * Workspace on the Worker that read the listing; the TUI offers removal under the same proof.
 */
function removalTarget(
	snapshot: WorkbenchSnapshot,
	workspaceId: string,
	listing: WorktreeFoundListing,
): WorkbenchWorktreeRemoval | null {
	const directory = primaryDirectory(snapshot, workspaceId);
	if (directory === null || directory.workerId !== listing.workerId) return null;
	const entry = listing.entries.find(
		(candidate) =>
			candidate.linked &&
			!candidate.checkout.bare &&
			sameDirectorySpelling(directory.path, candidate.checkout.worktreePath) &&
			candidate.workspaces.some((workspace) => workspace.workspaceId === workspaceId),
	);
	if (entry === undefined) return null;
	const workspace = snapshot.navigation.workspaces.find(
		(candidate) => candidate.workspaceId === workspaceId,
	);
	const areas = new Set(workspace === undefined ? [] : workspaceTerminalContexts(workspace));
	return {
		branch: shortBranch(entry.checkout.branch),
		path: directory.path,
		terminalCount: snapshot.terminalContexts
			.filter(({ terminalContextId }) => areas.has(terminalContextId))
			.flatMap(({ tabs }) => tabs)
			.reduce((count, tab) => count + boundTerminals(tab.root), 0),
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
		case 'checkout-in-use':
		case 'close-incomplete':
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

function failed(cause: WorkbenchWorktreeFailureCause): WorkbenchWorktreeOutcome {
	return { kind: 'failed', cause, resumable: null };
}

interface ServerWorktreesOptions {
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
	{ placesByRule = false, readsRemovalFacts = false }: ServerWorktreesOptions = {},
): WorkbenchWorktrees {
	/** The latest discovery of each source, which its commands act on. */
	const discoveries = new Map<string, DiscoveryFacts>();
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
			case 'removed':
				return expectation.kind === 'removed' &&
					sameDirectorySpelling(expectation.path, status.path) &&
					expectation.workspaceId === status.workspaceId
					? {
							kind: 'removed',
							...(status.branch === undefined ? {} : { branch: status.branch.kind }),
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
				} as const;
				if (
					expectation.kind !== 'removed' ||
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
		let counted = false;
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
					const files = outcome.status.progress.files ?? null;
					if (files !== null || counted) onFinding?.({ files });
					counted = files !== null;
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

	async function run(
		command: WorkbenchWorktreeCommand,
		onFinding?: OnFinding,
	): Promise<WorkbenchWorktreeOutcome> {
		if (command.kind === 'resume') {
			const stopped = stoppedRemovals.get(command.operationId);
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
				stoppedRemovals.delete(command.operationId);
			}
			return outcome;
		}
		let facts: DiscoveryFacts | undefined;
		const folder = command.directory;
		const panel = command.kind === 'remove' ? undefined : command.panel;
		if (
			(command.kind === 'create' && panel !== undefined) ||
			(command.kind !== 'remove' && folder !== undefined)
		) {
			// The person was shown nothing, so the command reads Git where its source stands first.
			const reading = await discoverSource(command.workspaceId, panel, folder);
			if (reading.kind === 'failed') {
				return failed(
					reading.reason === 'not-repository' ? 'not-repository' : 'listing-unavailable',
				);
			}
			facts = reading.facts;
		} else {
			facts = discoveries.get(sourceKey(command.workspaceId, panel, folder));
		}
		if (facts === undefined) return failed('source-changed');
		const operationId = createWorkbenchRequestId();
		const launch = {
			source: facts.source,
			geometry: DEFAULT_TERMINAL_GEOMETRY,
			trustRepository: false,
		};
		switch (command.kind) {
			case 'create': {
				onFinding?.({ repositoryRoot: facts.repositoryRoot });
				// Without an exact path the Server places the checkout by the Session's `worktrees.path`,
				// or an earlier Server's configured folder takes it, just as CLI --path wins over it.
				let { path } = command;
				if (path === undefined && !placesByRule) {
					const configured = await worktreesDirectory();
					if (configured === null) return failed('configuration-unavailable');
					if (configured.root !== null) {
						const destination = worktreeDestination(
							configured.root,
							facts.repositoryRoot,
							command.branch ?? `worktree/${operationId}`,
						);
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
							...launch,
							...(command.agentStart === undefined ? {} : { agentStart: command.agentStart }),
							...(command.branch === undefined ? {} : { branch: command.branch }),
							...(command.base === undefined ? {} : { base: command.base }),
							...(command.label === undefined ? {} : { label: command.label }),
							...(path === undefined ? {} : { path }),
						},
					},
					{ attempt: 1, expectation: { kind: 'opened', path: null }, operationId },
					onFinding,
				);
			}
			case 'open': {
				onFinding?.({ repositoryRoot: facts.repositoryRoot });
				// Nobody was shown the checkouts of a folder, so the one that holds it can be meant as well.
				const path = [
					...facts.discovery.checkouts.map((checkout) => checkout.path),
					...(folder === undefined ? [] : [facts.sourceCheckout]),
				].find((candidate) => sameDirectorySpelling(candidate, command.path));
				if (path === undefined) return failed('source-changed');
				return start(
					{
						kind: 'start',
						operationId,
						projectId: null,
						intent: { kind: 'open', ...launch, selector: { kind: 'path', path } },
					},
					{ attempt: 1, expectation: { kind: 'opened', path }, operationId },
					onFinding,
				);
			}
			case 'remove': {
				const { workspaceId } = command;
				const { removal } = facts.discovery;
				const directory = primaryDirectory(session.snapshot, workspaceId);
				// What the person confirmed must still be what Git offered and what the Workspace stands in.
				if (
					removal === null ||
					directory === null ||
					!sameDirectorySpelling(removal.path, command.path) ||
					!sameDirectorySpelling(directory.path, removal.path)
				) {
					return failed('source-changed');
				}
				// Only a Session that reads removal facts knows the branch field.
				if (command.deleteBranch !== undefined && !readsRemovalFacts) return failed('unsupported');
				return start(
					{
						kind: 'start',
						operationId,
						projectId: null,
						intent: {
							kind: 'remove',
							workspaceId,
							force: command.force === true,
							trustRepository: false,
							...(command.deleteBranch === undefined ? {} : { deleteBranch: command.deleteBranch }),
							...(command.leaveConfirmed === true ? { leaveConfirmed: true } : {}),
						},
					},
					{
						attempt: 1,
						expectation: { kind: 'removed', path: removal.path, workspaceId },
						operationId,
					},
					onFinding,
				);
			}
		}
	}

	async function listCheckouts(
		workspaceId: string,
		panel: WorkbenchPanelTerminal | undefined,
		directory: string | undefined,
	): Promise<DiscoveryReading> {
		const unavailable: DiscoveryReading = { kind: 'failed', reason: 'unavailable' };
		const deadline = performance.now() + DISCOVERY_MILLISECONDS;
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
		const discovery: WorkbenchWorktreeDiscovery = {
			checkouts: listing.entries
				.filter(
					(entry) =>
						!entry.checkout.bare && entry.checkout.worktreePath !== listing.source.checkoutPath,
				)
				.map((entry) => ({
					branch: shortBranch(entry.checkout.branch),
					path: entry.checkout.worktreePath,
					// The Server names the Workspaces standing there, the ones Open would reuse.
					workspaceStands: entry.workspaces.length > 0,
				})),
			removal: removalTarget(session.snapshot, workspaceId, listing),
			workspaceId,
		};
		return {
			kind: 'discovered',
			facts: {
				discovery,
				repositoryRoot: listing.source.repositoryRoot,
				source,
				sourceCheckout: listing.source.checkoutPath,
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
		const result = await listCheckouts(workspaceId, panel, directory);
		// Only the newest read speaks for the source, as only it reaches the menu or picker.
		if (readings.get(key) === reading) {
			if (result.kind === 'discovered') discoveries.set(key, result.facts);
			else discoveries.delete(key);
		}
		return result;
	}

	async function removalFacts(workspaceId: string): Promise<WorkbenchWorktreeRemovalFacts | null> {
		if (!readsRemovalFacts) return null;
		const requestId = createWorkbenchRequestId();
		const request = readRequest({
			kind: 'workbench.worktree-removal-facts',
			protocolVersion: WORKBENCH_PROTOCOL_VERSION,
			requestId,
			sessionId: session.snapshot.sessionId,
			workspaceId,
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
		async discover(
			workspaceId: string,
			panel?: WorkbenchPanelTerminal,
			directory?: string,
		): Promise<WorkbenchWorktreeDiscoveryResult> {
			const result = await discoverSource(workspaceId, panel, directory);
			const stoppedRemoval = stoppedRemovalOf(workspaceId);
			return result.kind === 'discovered'
				? { kind: 'discovered', discovery: result.facts.discovery, stoppedRemoval }
				: { ...result, stoppedRemoval };
		},
		async locate(
			workspaceId: string,
			panel?: WorkbenchPanelTerminal,
			directory?: string,
		): Promise<string | null> {
			// A Panel's terminal may have moved since it was last read, so Git is read where it stands now.
			const known =
				panel === undefined
					? discoveries.get(sourceKey(workspaceId, undefined, directory))
					: undefined;
			if (known !== undefined) return known.repositoryRoot;
			const reading = await listCheckouts(workspaceId, panel, directory);
			return reading.kind === 'discovered' ? reading.facts.repositoryRoot : null;
		},
		removalFacts,
		run,
	};
}
