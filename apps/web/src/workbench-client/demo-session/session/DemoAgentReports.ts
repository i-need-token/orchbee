import type {
	WorkbenchAgentNames,
	WorkbenchAgentNameSource,
	WorkbenchAgentObservation,
	WorkbenchAgentSnapshot,
	WorkbenchAgentSource,
} from '../../../workbench';
import type { DemoAgentReport } from '../terminal';

interface DemoAgentEntry {
	readonly binding: string;
	readonly report: DemoAgentReport;
	readonly sequence: bigint;
	readonly task: string | null;
}

/**
 * What the simulated Server observes of the Agents in its terminals: their labels and states for
 * the Sidebar and every Panel, and the tasks their titles name. Changes of one turn reach the
 * listeners together, as one Server message carries them.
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
			this.#entries.set(presentationId, {
				binding,
				report,
				sequence: moved ? this.#sequence : previous.sequence,
				task,
			});
		}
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
