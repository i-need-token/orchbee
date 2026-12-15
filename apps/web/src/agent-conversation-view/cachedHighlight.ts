import type { AgentConversationViewPorts } from './agent-conversation-view-ports';

type Highlight = AgentConversationViewPorts['highlight'];

/**
 * Keeps what highlighting the last `size` code blocks came to, so that a block scrolled back into
 * sight colors at once instead of being tokenized again. A highlighting that failed is not kept.
 */
export function cachedHighlight(highlight: Highlight, size: number): Highlight {
	const kept = new Map<string, ReturnType<Highlight>>();
	return (code, language) => {
		const key = `${language}\n${code}`;
		const found = kept.get(key);
		if (found !== undefined) {
			kept.delete(key);
			kept.set(key, found);
			return found;
		}
		const highlighted = highlight(code, language);
		kept.set(key, highlighted);
		highlighted.catch(() => {
			if (kept.get(key) === highlighted) kept.delete(key);
		});
		for (const oldest of kept.keys()) {
			if (kept.size <= size) break;
			kept.delete(oldest);
		}
		return highlighted;
	};
}
