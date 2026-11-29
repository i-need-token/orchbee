import type { WorkbenchAgentSnapshot } from '../types/workbench-agent-observation';
import type {
	WorkbenchSessionAgent,
	WorkbenchSessionRow,
	WorkbenchSessionsSnapshot,
} from '../types/workbench-sessions';
import {
	WorkbenchAgentNotificationScheduler,
	type WorkbenchAgentNotificationCandidate,
} from './WorkbenchAgentNotificationScheduler';
import { sameSession } from './workbench-session-rows';

/** A notification due about an Agent of a Session the window does not show. */
export interface WorkbenchSessionAgentCandidate {
	/** The Agent as the newest reading lists it. */
	readonly agent: WorkbenchSessionAgent;
	readonly kind: WorkbenchAgentNotificationCandidate['kind'];
	/** Its Session as the newest reading lists it. */
	readonly session: WorkbenchSessionRow;
}

/**
 * The notifications about the Agents of this computer's Sessions in the background, under the
 * window's own rules and read from each Session's Agents as its Server lists them. Nothing in the
 * window shows those Agents, so no paint withholds one. A Session that comes into the background,
 * or whose Server lists its Agents again, starts from a fresh baseline, so a switch raises nothing.
 */
export class WorkbenchSessionAgentNotifications {
	readonly #deliver: (candidate: WorkbenchSessionAgentCandidate) => void;
	readonly #schedulers = new Map<string, WorkbenchAgentNotificationScheduler>();
	#snapshot: WorkbenchSessionsSnapshot | null = null;

	constructor(deliver: (candidate: WorkbenchSessionAgentCandidate) => void) {
		this.#deliver = deliver;
	}

	/** Takes the newest reading of this computer's Sessions. */
	observe(snapshot: WorkbenchSessionsSnapshot | null): void {
		this.#snapshot = snapshot;
		const watched = new Set<string>();
		for (const row of snapshot?.sessions ?? []) {
			if (row.agents === null || sameSession(row.name, snapshot?.current ?? '')) continue;
			watched.add(row.name);
			let scheduler = this.#schedulers.get(row.name);
			if (scheduler === undefined) {
				const { name } = row;
				scheduler = new WorkbenchAgentNotificationScheduler((candidate) =>
					this.#raise(name, candidate),
				);
				this.#schedulers.set(name, scheduler);
			}
			scheduler.observe(agentSnapshot(row.agents));
		}
		for (const [name, scheduler] of this.#schedulers) {
			if (watched.has(name)) continue;
			scheduler.reset();
			this.#schedulers.delete(name);
		}
	}

	/** Forgets every reading, so the next one is a baseline again. */
	reset(): void {
		for (const scheduler of this.#schedulers.values()) scheduler.reset();
		this.#schedulers.clear();
		this.#snapshot = null;
	}

	#raise(name: string, candidate: WorkbenchAgentNotificationCandidate): void {
		const session = this.#snapshot?.sessions.find((row) => row.name === name);
		const agent = session?.agents?.find(
			(listed) => listed.presentationId === candidate.presentationId,
		);
		if (session === undefined || agent === undefined) return;
		this.#deliver({ agent, kind: candidate.kind, session });
	}
}

/** A Session's Agents as the window's own observations spell them. */
function agentSnapshot(agents: readonly WorkbenchSessionAgent[]): WorkbenchAgentSnapshot {
	return {
		complete: true,
		presentations: new Map(
			agents.map((agent) => [
				agent.presentationId,
				{
					agent: agent.agent,
					binding: `${agent.generation}:${agent.hostEpoch}:${agent.hostTerminalId}`,
					completion: agent.completion,
					sequence: BigInt(agent.sequence),
					state: agent.state,
				},
			]),
		),
	};
}
