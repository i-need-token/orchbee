import {
	TerminalPresentationIdSchema,
	type TerminalPresentationId,
} from '@orchbee/workbench-client-protocol';

import type {
	WorkbenchAgentConfirmation,
	WorkbenchAgentConfirmations,
	WorkbenchAgentObservation,
	WorkbenchAgentSource,
} from '../../../workbench';
import type { DemoTimeline } from '../demo-timeline';

/** How long a prompt stays the same before the Server counts it settled. */
const SETTLE_MILLISECONDS = 1_000;
/** How many prompts one run offers to answer, at most. */
const OFFER_LIMIT = 2;
/** The Agents whose routine confirmations the Server can answer, by the labels it observes. */
const ANSWERABLE_AGENTS: ReadonlySet<string> = new Set(['claude', 'codex', 'gemini', 'opencode']);

/** One Agent run, as the Server keeps it to answer the Agent's confirmations. */
interface DemoConfirmationRun {
	readonly binding: string;
	offers: number;
	/** The prompt the Agent waits on, by the observation that showed it; null while it waits on none. */
	prompt: bigint | null;
	readonly presentationId: TerminalPresentationId;
	row: WorkbenchAgentConfirmation;
	/** Stops waiting for the prompt to settle. */
	stopSettling: (() => void) | null;
}

/**
 * The simulated Server's runs that answer Agents' routine confirmations, one for each terminal
 * whose Agent it can answer for. Every run starts off. Unless the person has opted out, once the
 * prompt its Agent waits on has stayed the same for a second, the run offers to answer such
 * prompts: at most twice a run, and the offer goes with its prompt. Every prompt in the story is a
 * routine one, an edit or a command in the Workspace. No answer to an offer reaches the Session:
 * its windows take no one's pointer or keys, and the tour answers the Agents themselves.
 */
export class DemoAgentConfirmations implements WorkbenchAgentConfirmations {
	readonly #listeners = new Set<() => void>();
	readonly #runs = new Map<string, DemoConfirmationRun>();
	readonly #stopObserving: () => void;
	/** No offer timer for a Session that has already declined automatic replies. */
	readonly #timeline: DemoTimeline | null;
	#snapshot: ReadonlyMap<TerminalPresentationId, WorkbenchAgentConfirmation> = new Map();

	public constructor(observations: WorkbenchAgentSource, timeline: DemoTimeline | null) {
		this.#timeline = timeline?.scope() ?? null;
		const observe = (): void => {
			this.#observe(observations.getSnapshot().presentations);
		};
		this.#stopObserving = observations.subscribe(observe);
		observe();
	}

	public choose(): Promise<boolean> {
		return Promise.resolve(false);
	}

	public decline(): Promise<boolean> {
		return Promise.resolve(false);
	}

	public readonly getSnapshot = (): ReadonlyMap<
		TerminalPresentationId,
		WorkbenchAgentConfirmation
	> => this.#snapshot;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	public dispose(): void {
		this.#stopObserving();
		this.#timeline?.dispose();
		this.#runs.clear();
		this.#listeners.clear();
	}

	#observe(presentations: ReadonlyMap<string, WorkbenchAgentObservation>): void {
		let changed = false;
		// Another process in the terminal, or none the Server answers for, ends the run.
		for (const [presentationId, run] of this.#runs) {
			const observation = presentations.get(presentationId);
			if (observation?.binding === run.binding && ANSWERABLE_AGENTS.has(observation.agent)) {
				continue;
			}
			run.stopSettling?.();
			this.#runs.delete(presentationId);
			changed = true;
		}
		for (const [presentationId, observation] of presentations) {
			if (!ANSWERABLE_AGENTS.has(observation.agent)) continue;
			let run = this.#runs.get(presentationId);
			if (run === undefined) {
				run = {
					binding: observation.binding,
					offers: 0,
					prompt: null,
					presentationId: TerminalPresentationIdSchema.parse(presentationId),
					row: {
						agent: observation.agent,
						choice: 'off',
						offer: false,
						pressed: null,
						stopped: false,
					},
					stopSettling: null,
				};
				this.#runs.set(presentationId, run);
				changed = true;
			}
			if (this.#timeline === null) continue;
			const prompt = observation.state === 'blocked' ? observation.sequence : null;
			if (prompt === run.prompt) continue;
			// Another prompt starts its own wait, and an offer goes with the prompt it was about.
			run.prompt = prompt;
			run.stopSettling?.();
			const settling = run;
			run.stopSettling =
				prompt === null
					? null
					: this.#timeline.after(SETTLE_MILLISECONDS, () => this.#settled(settling));
			if (run.row.offer) {
				run.row = { ...run.row, offer: false };
				changed = true;
			}
		}
		if (changed) this.#publish();
	}

	#settled(run: DemoConfirmationRun): void {
		run.stopSettling = null;
		if (this.#runs.get(run.presentationId) !== run || run.offers >= OFFER_LIMIT) return;
		run.offers += 1;
		run.row = { ...run.row, offer: true };
		this.#publish();
	}

	#publish(): void {
		this.#snapshot = new Map(
			[...this.#runs.values()].map((run) => [run.presentationId, run.row] as const),
		);
		for (const listener of new Set(this.#listeners)) listener();
	}
}
