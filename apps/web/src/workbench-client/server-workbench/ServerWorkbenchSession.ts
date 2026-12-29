import {
	WORKBENCH_PROTOCOL_VERSION,
	type WorkbenchCommand,
	type WorkbenchCommandResult,
	type WorkbenchResponse,
	type WorkbenchSnapshot,
} from '@orchbee/workbench-client-protocol';

import {
	ContainedClientFault,
	notifyEachListener,
	reportContainedClientFault,
} from '../contained-client-fault';
import {
	decodeWorkbenchResponse,
	encodeWorkbenchRequest,
	ServerStreamRefusedError,
	type ServerConnection,
	type ServerSubscription,
} from '../server-connection';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import { identifyServerWorkbenchParts } from './identifyServerWorkbenchParts';

export type ServerWorkbenchAction = WorkbenchCommand['action'];
export type ServerWorkbenchOutcome = WorkbenchCommandResult['outcome'];

export type ServerWorkbenchSubmission =
	/** The Server answered. Any commit it reports has already reached this session's snapshot. */
	| { readonly kind: 'settled'; readonly outcome: ServerWorkbenchOutcome }
	/** Nothing reached the Server: it refused the stream, or there was nothing to ask. */
	| { readonly kind: 'not-submitted' }
	/** The request may have taken effect. It is never replayed. */
	| { readonly kind: 'outcome-unknown' };

export type ServerWorkbenchAnswer =
	| { readonly kind: 'answered'; readonly response: WorkbenchResponse }
	/** The Server refused the stream, so the request never reached it. */
	| { readonly kind: 'not-submitted' }
	/** The request may have taken effect. It is never replayed. */
	| { readonly kind: 'outcome-unknown' };

export type ServerWorkbenchEnd =
	| { readonly kind: 'connection-ended' }
	| { readonly kind: 'protocol-violation' }
	| { readonly kind: 'publication-ended' };

export type ServerWorkbenchConnection = Pick<
	ServerConnection,
	'exchange' | 'onEnded' | 'subscribe'
>;

type SnapshotListener = (snapshot: WorkbenchSnapshot) => void;

/**
 * How long a command waits for the publication carrying what it committed, so one publication
 * that never comes cannot hold every command behind it. The command then reports an unknown
 * outcome, and the publication still applies whenever it arrives.
 */
const COMMITTED_PUBLICATION_WAIT_MILLISECONDS = 10_000;
/** How often one command goes again that only pages naming themselves overtook. */
const PAGE_NAMES_RESENDS = 5;

interface PublicationWaiter {
	readonly resolve: () => void;
	readonly revision: bigint;
}

/**
 * The Workbench authority one Client connection observes. The Server's State stream is the only
 * source of its snapshot: a command never edits it, so every Client converges on what was
 * published. Commands run one at a time because each one names the revision it was decided from; the
 * few the Server checks against no revision may run together.
 */
export class ServerWorkbenchSession {
	readonly #connection: ServerWorkbenchConnection;
	readonly #endListeners = new Set<(end: ServerWorkbenchEnd) => void>();
	readonly #snapshotListeners = new Set<SnapshotListener>();
	readonly #stopConnectionWatch: () => void;
	#end: ServerWorkbenchEnd | null = null;
	#queue: Promise<unknown> = Promise.resolve();
	/** What the last turn waited for, while more commands may still share that turn. */
	#sharedTurn: Promise<unknown> | null = null;
	#snapshot: WorkbenchSnapshot;
	#subscription: ServerSubscription | null = null;
	#waiters: PublicationWaiter[] = [];
	/** The newest publication that arrived while the window was still busy with the last one. */
	#waitingRecord: Uint8Array | null = null;
	#windowBusy = false;

	private constructor(connection: ServerWorkbenchConnection, snapshot: WorkbenchSnapshot) {
		this.#connection = connection;
		this.#snapshot = snapshot;
		this.#stopConnectionWatch = connection.onEnded(() =>
			this.#finish({ kind: 'connection-ended' }),
		);
	}

	/** Resolves with the first published snapshot, and rejects when none can be read. */
	static open(connection: ServerWorkbenchConnection): Promise<ServerWorkbenchSession> {
		return new Promise((resolve, reject) => {
			let session: ServerWorkbenchSession | null = null;
			let stopWaiting = (): void => undefined;
			const fail = (end: ServerWorkbenchEnd): void => {
				if (session === null) {
					subscription.close();
					stopWaiting();
					reject(new Error(`The Workbench is unavailable: ${end.kind}.`));
				} else {
					session.#finish(end);
				}
			};
			// An ended connection refuses this call, which rejects the promise.
			const subscription = connection.subscribe(
				'state',
				encodeWorkbenchRequest({
					kind: 'workbench.snapshot.read',
					protocolVersion: WORKBENCH_PROTOCOL_VERSION,
					requestId: createWorkbenchRequestId(),
				}),
				{
					onClosed: () => fail({ kind: 'publication-ended' }),
					onFrame: (_kind, record) => {
						if (session !== null) {
							session.#receive(record);
							return;
						}
						const snapshot = readPublishedSnapshot(record);
						if (snapshot === null) {
							fail({ kind: 'protocol-violation' });
						} else {
							stopWaiting();
							session = new ServerWorkbenchSession(connection, snapshot);
							session.#subscription = subscription;
							resolve(session);
						}
					},
					// The next frame is a complete snapshot, so a gap in this stream loses nothing.
					onGap: () => undefined,
				},
			);
			// A connection that ended while the stream opened reports it here.
			stopWaiting = connection.onEnded(() => fail({ kind: 'connection-ended' }));
		});
	}

	get ended(): ServerWorkbenchEnd | null {
		return this.#end;
	}

	get snapshot(): WorkbenchSnapshot {
		return this.#snapshot;
	}

	subscribe(listener: SnapshotListener): () => void {
		this.#snapshotListeners.add(listener);
		return () => this.#snapshotListeners.delete(listener);
	}

	onEnded(listener: (end: ServerWorkbenchEnd) => void): () => void {
		if (this.#end !== null) {
			listener(this.#end);
			return () => undefined;
		}
		this.#endListeners.add(listener);
		return () => this.#endListeners.delete(listener);
	}

	/**
	 * `decide` runs when this command's turn comes and reads the snapshot its revision names, so nothing
	 * it chose is older than what the Server checks it against. Null asks for nothing, and so does a
	 * decision that throws, which is reported; the commands queued behind either still run.
	 *
	 * Each time a page names itself or moves to another address, up to once a second for each, the
	 * Workbench is newer, though nothing a person chose from has changed. A command that only this
	 * overtook, which the Server refuses before any effect, is decided and sent again.
	 *
	 * Commands the Server checks against no revision may go `together`: those submitted one after the
	 * other share a turn and run at the same time. Any other command waits for all of them, and those
	 * submitted after it wait for that one.
	 */
	submit(
		decide: (snapshot: WorkbenchSnapshot) => ServerWorkbenchAction | null,
		{ together = false }: { readonly together?: boolean } = {},
	): Promise<ServerWorkbenchSubmission> {
		const shared = together ? this.#sharedTurn : null;
		const turn = shared ?? this.#queue;
		const submission = turn.then(() => this.#submitNext(decide));
		const settled = submission.catch(() => undefined);
		this.#queue = shared === null ? settled : Promise.all([this.#queue, settled]);
		this.#sharedTurn = together ? turn : null;
		return submission;
	}

	/** A request that names no revision has no place in the commands' line, so it never waits for one. */
	async ask(
		request: Parameters<typeof encodeWorkbenchRequest>[0],
		timeoutMilliseconds?: number,
	): Promise<ServerWorkbenchAnswer> {
		if (this.#end !== null) return { kind: 'not-submitted' };
		let record: Uint8Array;
		try {
			record = await this.#connection.exchange(
				encodeWorkbenchRequest(request),
				timeoutMilliseconds === undefined ? {} : { timeoutMilliseconds },
			);
		} catch (error) {
			return error instanceof ServerStreamRefusedError
				? { kind: 'not-submitted' }
				: { kind: 'outcome-unknown' };
		}
		try {
			return { kind: 'answered', response: decodeWorkbenchResponse(record) };
		} catch {
			this.#finish({ kind: 'protocol-violation' });
			return { kind: 'outcome-unknown' };
		}
	}

	/** Settles once this session's snapshot has reached `revision`, or once it can no longer. */
	published(revision: string): Promise<void> {
		return this.#published(BigInt(revision));
	}

	dispose(): void {
		this.#finish({ kind: 'connection-ended' });
	}

	async #submitNext(
		decide: (snapshot: WorkbenchSnapshot) => ServerWorkbenchAction | null,
	): Promise<ServerWorkbenchSubmission> {
		for (let resends = 0; ; resends += 1) {
			const decidedFrom = this.#snapshot;
			const submission = await this.#send(decide);
			if (
				resends === PAGE_NAMES_RESENDS ||
				submission.kind !== 'settled' ||
				submission.outcome.kind !== 'rejected' ||
				submission.outcome.reason !== 'revision-mismatch' ||
				!differOnlyInPageNames(decidedFrom, this.#snapshot)
			) {
				return submission;
			}
		}
	}

	async #send(
		decide: (snapshot: WorkbenchSnapshot) => ServerWorkbenchAction | null,
	): Promise<ServerWorkbenchSubmission> {
		if (this.#end !== null) return { kind: 'not-submitted' };
		let action: ServerWorkbenchAction | null;
		try {
			action = decide(this.#snapshot);
		} catch (error) {
			reportContainedClientFault(new ContainedClientFault('command-decision', error));
			return { kind: 'not-submitted' };
		}
		if (action === null) return { kind: 'not-submitted' };
		const requestId = createWorkbenchRequestId();
		let record: Uint8Array;
		try {
			record = await this.#connection.exchange(
				encodeWorkbenchRequest({
					action,
					expectedRevision: this.#snapshot.revision,
					kind: 'workbench.command',
					protocolVersion: WORKBENCH_PROTOCOL_VERSION,
					requestId,
					sessionId: this.#snapshot.sessionId,
				}),
			);
		} catch (error) {
			return error instanceof ServerStreamRefusedError
				? { kind: 'not-submitted' }
				: { kind: 'outcome-unknown' };
		}
		const outcome = this.#readOutcome(record, requestId);
		if (outcome === null) return { kind: 'outcome-unknown' };
		const revision = observableRevision(outcome);
		if (revision !== null && !(await this.#publishedWithin(revision))) {
			return { kind: 'outcome-unknown' };
		}
		return { kind: 'settled', outcome };
	}

	#readOutcome(record: Uint8Array, requestId: string): ServerWorkbenchOutcome | null {
		try {
			const response = decodeWorkbenchResponse(record);
			if (response.kind === 'workbench.command.result' && response.requestId === requestId) {
				return response.outcome;
			}
		} catch {
			// The response is a defect of this cohort, reported below.
		}
		this.#finish({ kind: 'protocol-violation' });
		return null;
	}

	#published(revision: bigint): Promise<void> {
		if (this.#end !== null || BigInt(this.#snapshot.revision) >= revision) {
			return Promise.resolve();
		}
		return new Promise((resolve) => this.#waiters.push({ resolve, revision }));
	}

	/** True once the snapshot reached `revision`; false when the bound passed first. */
	#publishedWithin(revision: bigint): Promise<boolean> {
		let timer: ReturnType<typeof setTimeout> | undefined;
		return Promise.race([
			this.#published(revision).then(() => true),
			new Promise<boolean>((resolve) => {
				timer = setTimeout(() => resolve(false), COMMITTED_PUBLICATION_WAIT_MILLISECONDS);
			}),
		]).finally(() => clearTimeout(timer));
	}

	/**
	 * Applies a publication at once unless the window is still busy with the last one. Of those that
	 * arrive meanwhile only the newest is read, as the TUI's connection does for every State stream:
	 * each is the whole Workbench, and showing every one would leave the window further behind with
	 * each change.
	 */
	#receive(record: Uint8Array): void {
		if (this.#windowBusy) {
			this.#waitingRecord = record;
			return;
		}
		const snapshot = readPublishedSnapshot(record);
		if (snapshot === null) {
			this.#finish({ kind: 'protocol-violation' });
			return;
		}
		this.#publish(snapshot);
		this.#windowBusy = true;
		// Runs once the window has rendered this one and taken in every frame that came by then.
		setTimeout(() => {
			this.#windowBusy = false;
			const newest = this.#waitingRecord;
			this.#waitingRecord = null;
			if (newest !== null && this.#end === null) this.#receive(newest);
		}, 0);
	}

	#publish(snapshot: WorkbenchSnapshot): void {
		this.#snapshot = snapshot;
		notifyEachListener(this.#snapshotListeners, 'snapshot-listener', (listener) =>
			listener(snapshot),
		);
		const revision = BigInt(snapshot.revision);
		const waiting: PublicationWaiter[] = [];
		for (const waiter of this.#waiters) {
			if (revision >= waiter.revision) waiter.resolve();
			else waiting.push(waiter);
		}
		this.#waiters = waiting;
	}

	#finish(end: ServerWorkbenchEnd): void {
		if (this.#end !== null) return;
		this.#end = end;
		this.#stopConnectionWatch();
		this.#subscription?.close();
		this.#subscription = null;
		for (const waiter of this.#waiters) waiter.resolve();
		this.#waiters = [];
		const listeners = [...this.#endListeners];
		this.#endListeners.clear();
		notifyEachListener(listeners, 'session-end-listener', (listener) => listener(end));
		this.#snapshotListeners.clear();
	}
}

/** Whether `after` is a newer Workbench in which pages have only named themselves or moved on. */
function differOnlyInPageNames(before: WorkbenchSnapshot, after: WorkbenchSnapshot): boolean {
	return (
		before.revision !== after.revision &&
		identifyServerWorkbenchParts({ ...before, revision: null }) ===
			identifyServerWorkbenchParts({ ...after, revision: null })
	);
}

function readPublishedSnapshot(record: Uint8Array): WorkbenchSnapshot | null {
	try {
		const response = decodeWorkbenchResponse(record);
		return response.kind === 'workbench.snapshot.result' && response.outcome.kind === 'available'
			? response.outcome.snapshot
			: null;
	} catch {
		return null;
	}
}

/**
 * The revision a publication must reach before the answer means what it says here: a commit is
 * visible, and a refusal naming a newer Workbench can be compared with what the person was shown.
 */
function observableRevision(outcome: ServerWorkbenchOutcome): bigint | null {
	switch (outcome.kind) {
		case 'rejected':
			return outcome.reason === 'revision-mismatch' || outcome.reason === 'confirmation-required'
				? BigInt(outcome.revision)
				: null;
		case 'denied':
		case 'unavailable':
		case 'unchanged':
		case 'launch-profile-unavailable':
		case 'launch-profile-ambiguous':
			return null;
		case 'tab-close-accepted':
		case 'panel-close-accepted':
		case 'content-close-accepted':
		case 'workspace-close-accepted':
			return BigInt(outcome.acceptedRevision);
		default:
			return BigInt(outcome.revision);
	}
}
