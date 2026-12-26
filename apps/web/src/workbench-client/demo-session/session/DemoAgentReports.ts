import {
	resolveWorkbenchAgentDisplayState,
	type WorkbenchAgentNames,
	type WorkbenchAgentNameSource,
	type WorkbenchAgentObservation,
	type WorkbenchAgentSnapshot,
	type WorkbenchAgentSource,
} from '../../../workbench';
import type { DemoAgentReport } from '../terminal';

/** Whether the Agent's finished turn waits for the person: see {@link completionAfter}. */
type DemoCompletion = NonNullable<WorkbenchAgentObservation['completion']>;

interface DemoAgentEntry {
	readonly binding: string;
	readonly completion: DemoCompletion;
	readonly report: DemoAgentReport;
	readonly sequence: bigint;
	/** When the Agent began to show the state its row shows, as the Server stamps it. */
	readonly since: number;
	readonly task: string | null;
	/** Whether a turn is under way that ends in a completion: the Agent worked since it last rested. */
	readonly turn: boolean;
}

/**
 * The Server's completion after an Agent's report, kept for one terminal incarnation and Agent:
 * working starts a turn and clears what came before, and a turn that comes to rest, or an Agent
 * that says it is done, awaits the person until they type into it or mark the turn seen.
 */
function completionAfter(
	previous: DemoAgentEntry | undefined,
	binding: string,
	report: DemoAgentReport,
): Pick<DemoAgentEntry, 'completion' | 'turn'> {
	const same = previous?.binding === binding && previous.report.label === report.label;
	const completion = same ? previous.completion : 'none';
	const turn = same && previous.turn;
	switch (report.state) {
		case 'working':
			return { completion: 'none', turn: true };
		case 'idle':
			return turn ? { completion: 'awaiting-input', turn: false } : { completion, turn };
		case 'done':
			return { completion: 'awaiting-input', turn: false };
		case 'blocked':
		case 'opening':
			return { completion, turn };
	}
}

/** The state a row shows for an entry: its report with the completion. */
function shownState(entry: Pick<DemoAgentEntry, 'completion' | 'report'>) {
	return resolveWorkbenchAgentDisplayState({
		completion: entry.completion,
		state: entry.report.state,
	});
}

/**
 * What the simulated Server observes of the Agents in its terminals: their labels, states and
 * finished turns for the Sidebar and every Panel, and the tasks their titles name. Changes of one
 * turn reach the listeners together, as one Server message carries them.
 */
export class DemoAgentReports {
	readonly #entries = new Map<string, DemoAgentEntry>();
	readonly #listeners = new Set<() => void>();
	#names: ReadonlyMap<string, WorkbenchAgentNames> = new Map();
	#notifying = false;
	#sequence = 0n;
	#snapshot: WorkbenchAgentSnapshot = { complete: true, presentations: new Map() };

	public readonly names: WorkbenchAgentNameSource = {
		getSnapshot: () => this.#names,
		subscribe: (listener) => this.#subscribe(listener),
	};

	public readonly observations: WorkbenchAgentSource = {
		getSnapshot: () => this.#snapshot,
		subscribe: (listener) => this.#subscribe(listener),
	};

	/** Reports what runs in a Presentation's terminal now: an Agent, or none. */
	public report(
		presentationId: string,
		binding: string,
		report: DemoAgentReport | null,
		task: string | null,
	): void {
		const previous = this.#entries.get(presentationId);
		if (report === null) {
			if (previous === undefined) return;
			this.#entries.delete(presentationId);
		} else {
			const moved =
				previous?.binding !== binding ||
				previous.report.label !== report.label ||
				previous.report.state !== report.state;
			if (!moved && previous.task === task) return;
			if (moved) this.#sequence += 1n;
			const { completion, turn } = moved ? completionAfter(previous, binding, report) : previous;
			// The same Agent that goes on showing the same state keeps the time it began to.
			const lasting =
				previous?.binding === binding &&
				previous.report.label === report.label &&
				shownState(previous) === shownState({ completion, report });
			this.#entries.set(presentationId, {
				binding,
				completion,
				report,
				sequence: moved ? this.#sequence : previous.sequence,
				since: lasting ? previous.since : Date.now(),
				task,
				turn,
			});
		}
		this.#changed();
	}

	/**
	 * Marks the finished turn of the Agent in a Presentation's terminal as seen, as a key typed there
	 * or a double-click on its row does; an Agent that is not done is left as it is.
	 */
	public acknowledge(presentationId: string): void {
		const entry = this.#entries.get(presentationId);
		if (entry?.completion !== 'awaiting-input') return;
		const seen: DemoAgentEntry = { ...entry, completion: 'acknowledged' };
		this.#entries.set(
			presentationId,
			shownState(seen) === shownState(entry) ? seen : { ...seen, since: Date.now() },
		);
		this.#changed();
	}

	/** Forgets Presentations that no longer exist. */
	public retain(presentationIds: ReadonlySet<string>): void {
		let removed = false;
		for (const presentationId of this.#entries.keys()) {
			if (presentationIds.has(presentationId)) continue;
			this.#entries.delete(presentationId);
			removed = true;
		}
		if (removed) this.#changed();
	}

	public dispose(): void {
		this.#listeners.clear();
	}

	#changed(): void {
		if (this.#notifying) return;
		this.#notifying = true;
		queueMicrotask(() => {
			this.#notifying = false;
			const presentations = new Map<string, WorkbenchAgentObservation>();
			const names = new Map<string, WorkbenchAgentNames>();
			for (const [presentationId, entry] of this.#entries) {
				presentations.set(presentationId, {
					agent: entry.report.label,
					binding: entry.binding,
					completion: entry.completion,
					displayStateSince: entry.since,
					sequence: entry.sequence,
					state: entry.report.state,
				});
				names.set(presentationId, {
					binding: entry.binding,
					name: null,
					reportedTitle: null,
					terminalTitle: entry.task,
				});
			}
			this.#snapshot = { complete: true, presentations };
			this.#names = names;
			for (const listener of this.#listeners) listener();
		});
	}

	#subscribe(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	}
}
