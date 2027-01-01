import {
	WORKBENCH_PROTOCOL_VERSION,
	type TerminalPresentationId,
} from '@orchbee/workbench-client-protocol';

import type { ProjectedTerminalQuotaResume, SeenQuotaNotice } from '../projected-terminal-surface';
import type { ServerConnection } from '../server-connection';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import { listBoundPresentationIds } from './listBoundPresentationIds';
import {
	ServerPresentationRowSource,
	type ServerPanelAgentOutcome,
} from './ServerPresentationRowSource';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

type ResumeRow = Extract<
	ServerPanelAgentOutcome,
	{ readonly kind: 'quota-resumes' }
>['presentations'][number];
type ResumeSession = Pick<ServerWorkbenchSession, 'ask' | 'onEnded' | 'snapshot' | 'subscribe'>;

interface HeldResume {
	readonly binding: NonNullable<ResumeRow['binding']>;
	readonly shown: ProjectedTerminalQuotaResume;
}

/**
 * The Server applies a choice under one lock and answers at once, so a late answer means that the
 * request was lost behind this connection's other requests or with the connection.
 */
const REPLY_MILLISECONDS = 10_000;

/**
 * The usage-limit notice each bound Presentation's Agent stopped at, whether the Agent goes on by
 * itself, and the request that changes that for one notice. Only a Session whose handshake lists
 * `agent-quota-resume` serves them, so its composition creates this only there. The Server owns
 * every value but `hidden`, which is this window's: a line a person closed stays closed here for as
 * long as that notice stands, also where the terminal hides it for a while and the Server sends no
 * row about it until it is back.
 */
export class ServerQuotaResumes {
	readonly #hidden = new Map<TerminalPresentationId, SeenQuotaNotice>();
	readonly #listeners = new Set<() => void>();
	readonly #resumes = new Map<TerminalPresentationId, HeldResume>();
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
			for (const presentationId of this.#hidden.keys()) {
				if (!bound.has(presentationId)) this.#hidden.delete(presentationId);
			}
			let changed = false;
			for (const presentationId of this.#resumes.keys()) {
				if (!bound.has(presentationId)) changed = this.#resumes.delete(presentationId) || changed;
			}
			if (changed) this.#publish();
		});
	}

	/** The same object answers until what it shows changes. */
	readonly getSnapshot = (
		presentationId: TerminalPresentationId,
	): ProjectedTerminalQuotaResume | null => this.#resumes.get(presentationId)?.shown ?? null;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Asks for the resume after `seen`, or calls it off. Resolves false when not applied. */
	readonly choose = async (
		presentationId: TerminalPresentationId,
		seen: SeenQuotaNotice,
		resume: boolean,
	): Promise<boolean> => {
		const held = this.#resumes.get(presentationId);
		if (held === undefined || held.shown.terminal !== seen.terminal) return false;
		const requestId = createWorkbenchRequestId();
		let answer: Awaited<ReturnType<ResumeSession['ask']>>;
		try {
			answer = await this.#session.ask(
				{
					action: {
						// The terminal and the notice the person saw; the Server refuses any other.
						expectedBinding: held.binding,
						kind: 'quota-resume-choose',
						notice: seen.notice,
						presentationId,
						resume,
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
		// Asked for from Action search over a closed line, it is answered by the line.
		this.#hidden.delete(presentationId);
		this.#receive([answer.response.outcome.presentation]);
		return true;
	};

	/** Closes the line about `notice` in this window; whether the Agent goes on stays as it is. */
	readonly hide = (presentationId: TerminalPresentationId, notice: number): void => {
		const held = this.#resumes.get(presentationId);
		if (held?.shown.notice !== notice || held.shown.hidden) return;
		this.#hidden.set(presentationId, { notice, terminal: held.shown.terminal });
		this.#resumes.set(presentationId, { ...held, shown: { ...held.shown, hidden: true } });
		this.#publish();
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
		for (const { binding, presentationId, resume } of rows) {
			if (binding === null || resume === null || resume.phase === 'unknown') {
				changed = this.#resumes.delete(presentationId) || changed;
				continue;
			}
			const hidden = this.#hidden.get(presentationId);
			const shown: ProjectedTerminalQuotaResume = {
				...resume,
				hidden: hidden?.notice === resume.notice && hidden.terminal === binding.terminalId,
				phase: resume.phase,
				terminal: binding.terminalId,
			};
			const prior = this.#resumes.get(presentationId);
			if (prior === undefined || !sameResume(prior.shown, shown)) changed = true;
			this.#resumes.set(presentationId, {
				binding,
				shown: prior !== undefined && sameResume(prior.shown, shown) ? prior.shown : shown,
			});
		}
		if (changed) this.#publish();
	}

	#publish(): void {
		for (const listener of this.#listeners) listener();
	}
}

function sameResume(
	left: ProjectedTerminalQuotaResume,
	right: ProjectedTerminalQuotaResume,
): boolean {
	return (
		left.at === right.at &&
		left.draft === right.draft &&
		left.due === right.due &&
		left.hidden === right.hidden &&
		left.notice === right.notice &&
		left.phase === right.phase &&
		left.prompt === right.prompt &&
		left.stop === right.stop &&
		left.terminal === right.terminal
	);
}
