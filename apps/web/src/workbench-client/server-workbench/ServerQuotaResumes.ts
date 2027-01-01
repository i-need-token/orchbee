import {
	WORKBENCH_PROTOCOL_VERSION,
	type TerminalPresentationId,
} from '@orchbee/workbench-client-protocol';

import type { ServerConnection } from '../server-connection';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import { listBoundPresentationIds } from './listBoundPresentationIds';
import {
	ServerPresentationRowSource,
	type ServerPanelAgentAction,
	type ServerPanelAgentOutcome,
} from './ServerPresentationRowSource';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

type ResumeRow = Extract<
	ServerPanelAgentOutcome,
	{ readonly kind: 'quota-resumes' }
>['presentations'][number];
type ResumeChoice = Extract<
	ServerPanelAgentAction,
	{ readonly kind: 'quota-resume-choose' }
>['choice'];
type ResumeSession = Pick<ServerWorkbenchSession, 'ask' | 'onEnded' | 'snapshot' | 'subscribe'>;

/** The Server answers from what it holds, so a late answer means that the request was lost. */
const REPLY_MILLISECONDS = 10_000;

/**
 * Whether the Agent in each bound Presentation goes on once its usage limit has reset, and a
 * person's word about one limit. Only a Session whose handshake lists `agent-quota-resume` serves
 * it, so its composition creates this only there. What a person chose shows only as the Server's
 * rows report it.
 */
export class ServerQuotaResumes {
	readonly #listeners = new Set<() => void>();
	/** The rows with something to tell. */
	readonly #rows = new Map<TerminalPresentationId, ResumeRow>();
	readonly #session: ResumeSession;
	readonly #source: ServerPresentationRowSource<ResumeRow>;
	readonly #stopSession: () => void;

	constructor(connection: Pick<ServerConnection, 'subscribe'>, session: ResumeSession) {
		this.#session = session;
		this.#source = new ServerPresentationRowSource<ResumeRow>(
			{
				action: (presentationIds) => ({ kind: 'quota-resumes', presentationIds }),
				// The most Presentations the Server answers in one `quota-resumes` request.
				limit: 64,
				rows: (outcome) => (outcome.kind === 'quota-resumes' ? outcome.presentations : null),
			},
			connection,
			session,
			(rows) => this.#receive(rows),
		);
		// A Presentation that left the Workbench has no stream to say so.
		this.#stopSession = session.subscribe((snapshot) => {
			const bound = new Set(listBoundPresentationIds(snapshot));
			for (const presentationId of this.#rows.keys()) {
				if (!bound.has(presentationId)) this.#rows.delete(presentationId);
			}
		});
	}

	/** The same object answers until it changes. */
	readonly getSnapshot = (presentationId: TerminalPresentationId): ResumeRow['resume'] =>
		this.#rows.get(presentationId)?.resume ?? null;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Sends a person's word about the limit that shows now; false where it was not taken. */
	readonly choose = async (
		presentationId: TerminalPresentationId,
		choice: ResumeChoice,
	): Promise<boolean> => {
		const row = this.#rows.get(presentationId);
		if (row === undefined || row.binding === null || row.resume === null) return false;
		const requestId = createWorkbenchRequestId();
		let answer: Awaited<ReturnType<ResumeSession['ask']>>;
		try {
			answer = await this.#session.ask(
				{
					action: {
						choice,
						expectedBinding: row.binding,
						kind: 'quota-resume-choose',
						presentationId,
						resumesAt: row.resume.resumesAt,
					},
					kind: 'workbench.panel-agent',
					protocolVersion: WORKBENCH_PROTOCOL_VERSION,
					requestId,
					sessionId: this.#session.snapshot.sessionId,
				},
				REPLY_MILLISECONDS,
			);
		} catch {
			return false;
		}
		if (
			answer.kind !== 'answered' ||
			answer.response.kind !== 'workbench.panel-agent.result' ||
			answer.response.requestId !== requestId ||
			answer.response.outcome.kind !== 'quota-resume-chosen' ||
			answer.response.outcome.presentation.presentationId !== presentationId
		) {
			return false;
		}
		this.#receive([answer.response.outcome.presentation]);
		return true;
	};

	/** Opens again every stream the Server closed, as it does after replacing a lost Worker. */
	reopenClosed(): void {
		this.#source.reopenClosed();
	}

	dispose(): void {
		this.#stopSession();
		this.#source.dispose();
		this.#listeners.clear();
	}

	#receive(rows: readonly ResumeRow[]): void {
		let changed = false;
		for (const row of rows) {
			const prior = this.#rows.get(row.presentationId);
			if (row.resume === null) {
				changed = this.#rows.delete(row.presentationId) || changed;
			} else if (prior === undefined || !sameRow(prior, row)) {
				this.#rows.set(row.presentationId, row);
				changed = true;
			}
		}
		if (!changed) return;
		for (const listener of this.#listeners) listener();
	}
}

function sameRow(left: ResumeRow, right: ResumeRow): boolean {
	return (
		left.binding?.workerId === right.binding?.workerId &&
		left.binding?.terminalId === right.binding?.terminalId &&
		left.resume?.state === right.resume?.state &&
		left.resume?.resumesAt === right.resume?.resumesAt &&
		left.resume?.sends === right.resume?.sends
	);
}
