import type { AgentConversationViewPorts } from './agent-conversation-view-ports';

type FileProbe = NonNullable<AgentConversationViewPorts['probeFile']>;

/** Of how many names the view keeps what the application found. */
const KEPT = 512;

function latest(names: Map<string, boolean>): Map<string, boolean> {
	for (const oldest of names.keys()) {
		if (names.size <= KEPT) break;
		names.delete(oldest);
	}
	return names;
}

/**
 * Which of the names a conversation's messages write name a file, as the application finds, so that a
 * message scrolled back into sight shows its links to files at once instead of asking again. What the
 * view before found shows at once too, until this one has asked again. A name the application could not
 * tell about is not kept.
 */
export class ConversationFiles {
	readonly #before: ReadonlyMap<string, boolean>;
	/** What this view found, by the names, the last one asked about at the end. */
	readonly #found = new Map<string, boolean>();
	readonly #probe: FileProbe;

	constructor(probe: FileProbe, before: ReadonlyMap<string, boolean> = new Map()) {
		this.#before = before;
		this.#probe = probe;
	}

	/** Whether a name names a file, as far as that is known. */
	readonly known = (name: string): boolean | undefined =>
		this.#found.get(name) ?? this.#before.get(name);

	readonly probe: FileProbe = async (name, signal) => {
		const known = this.#found.get(name);
		const found = known ?? (await this.#probe(name, signal));
		if (found === null) return null;
		this.#found.delete(name);
		this.#found.set(name, found);
		latest(this.#found);
		return found;
	};

	/** All that is known, for the view after this one. */
	all(): ReadonlyMap<string, boolean> {
		return latest(new Map([...this.#before, ...this.#found]));
	}
}
