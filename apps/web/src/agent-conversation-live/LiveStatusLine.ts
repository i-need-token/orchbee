import type { AgentScreenRow } from '../agent-conversation-model';
import type { LiveInterfaceReading } from './live-interface-contract';

/**
 * The status line the person has the Agent draw at the foot of its screen, as it was drawn last. A
 * screen leaves it out for a moment while it draws, while a page of the Agent's stands over the input
 * box, and as Orchbee goes through the Agent's screens for the person, so that it is gone only once
 * the input box stands without one with nothing under way there.
 */
export class LiveStatusLine {
	/** Whether the input box, as read last, stands without one. */
	#left = false;
	#rows: readonly AgentScreenRow[] | null;

	/** `rows` are those it had when the conversation showed before; null for none. */
	constructor(rows: readonly AgentScreenRow[] | null) {
		this.#rows = rows;
	}

	/** Its rows, the same object while they are drawn alike; null for none. */
	rows(): readonly AgentScreenRow[] | null {
		return this.#rows;
	}

	/** Takes what the Session reads of the Agent's screen now. */
	read(reading: LiveInterfaceReading): void {
		if (reading.kind === 'none') {
			this.#left = false;
			this.#rows = null;
			return;
		}
		if (reading.kind !== 'read') return;
		const { statusLine: rows, surface } = reading;
		this.#left = rows === undefined && surface.kind === 'main';
		if (rows === undefined || JSON.stringify(rows) === JSON.stringify(this.#rows)) return;
		this.#rows = rows;
	}

	/** Takes the screen as it was read last for how it stands, as nothing is under way there. */
	settle(): void {
		if (this.#left) this.#rows = null;
	}
}
