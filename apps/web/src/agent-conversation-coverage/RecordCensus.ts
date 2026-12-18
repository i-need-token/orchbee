/**
 * Where the view shows what records of one type hold, by the components of the coverage table, or
 * why it shows nothing of them.
 */
export type RecordLanding =
	/** T1: a person's message. */
	| 'message'
	/** T2: the line that says what started a turn the person did not start. */
	| 'trigger'
	/** T3 or T8: what the Agent said along the way or as its answer, by where it falls in its turn. */
	| 'text'
	/** T4. */
	| 'thinking'
	/** T5: a step's line. */
	| 'step'
	/** T6: a step's details, as the step's result. */
	| 'details'
	/** T7. */
	| 'subagent'
	/** T9: how a turn ended and how long it took, which its fold line says. */
	| 'fold'
	/** T10. */
	| 'divider'
	/** T11. */
	| 'notice'
	/** T12. */
	| 'error'
	/** T13. */
	| 'plan'
	/** T14. */
	| 'question'
	/** T15: what became of an approval the person was asked for. */
	| 'approval'
	/** H1: the conversation's title, folder and links, which its Panel's header and menu show. */
	| 'header'
	/** C3–C6: the values the model, effort, mode and usage controls show. */
	| 'controls'
	/** D6. */
	| 'background'
	/** Shows nothing: the Agent's own bookkeeping. */
	| 'internal'
	/** Shows nothing: what the Agent tells its model, which its own screen does not show either. */
	| 'model-context'
	/** Shows nothing: another record says the same. */
	| 'duplicate'
	/** Shows nothing yet: kept for a feature to come, such as going back to a point. */
	| 'later'
	/** T18: no reader knows it. */
	| 'unrecognized';

/** How many records of one type a reading met that landed in one place. */
export interface CensusEntry {
	/** The record's type, with the kind inside it that tells what it holds, as `system/away_summary`. */
	readonly type: string;
	readonly landing: RecordLanding;
	readonly count: number;
}

/** How many records of each type a reading met, and where each of them landed. */
export class RecordCensus {
	readonly #counts = new Map<string, Map<RecordLanding, number>>();

	count(type: string, landing: RecordLanding, times = 1): void {
		let landings = this.#counts.get(type);
		if (landings === undefined) {
			landings = new Map();
			this.#counts.set(type, landings);
		}
		landings.set(landing, (landings.get(landing) ?? 0) + times);
	}

	/** Adds what another reading met, as a reader whose records turned out to repeat others. */
	add(entries: readonly CensusEntry[], landing: RecordLanding | null = null): void {
		for (const entry of entries) this.count(entry.type, landing ?? entry.landing, entry.count);
	}

	entries(): CensusEntry[] {
		const entries: CensusEntry[] = [];
		for (const [type, landings] of this.#counts) {
			for (const [landing, count] of landings) entries.push({ count, landing, type });
		}
		return entries;
	}
}
