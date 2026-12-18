import type { AgentConversationViewPorts } from './agent-conversation-view-ports';

type FileProbe = NonNullable<AgentConversationViewPorts['probeFile']>;

/**
 * Keeps what the application found the last `size` names of files to name, so that a message
 * scrolled back into sight shows its links to files at once instead of asking again. A name the
 * application could not tell about is not kept.
 */
export function cachedFileProbe(probe: FileProbe, size: number): FileProbe {
	const kept = new Map<string, boolean>();
	return async (name, signal) => {
		const known = kept.get(name);
		if (known !== undefined) {
			kept.delete(name);
			kept.set(name, known);
			return known;
		}
		const found = await probe(name, signal);
		if (found === null) return null;
		kept.set(name, found);
		for (const oldest of kept.keys()) {
			if (kept.size <= size) break;
			kept.delete(oldest);
		}
		return found;
	};
}
