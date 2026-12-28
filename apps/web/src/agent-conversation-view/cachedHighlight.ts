import type { AgentConversationViewPorts } from './agent-conversation-view-ports';

type Highlight = AgentConversationViewPorts['highlight'];

/**
 * Keeps what highlighting the last code blocks came to, `most` characters of code of them, so that a
 * block scrolled back into sight colors at once instead of being tokenized again. A highlighting that
 * failed is not kept.
 */
export function cachedHighlight(highlight: Highlight, most: number): Highlight {
	const kept = new Map<string, ReturnType<Highlight>>();
	let size = 0;
	const drop = (key: string): void => {
		if (kept.delete(key)) size -= key.length;
	};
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
		size += key.length;
		highlighted.catch(() => {
			if (kept.get(key) === highlighted) drop(key);
		});
		for (const oldest of kept.keys()) {
			if (size <= most) break;
			drop(oldest);
		}
		return highlighted;
	};
}
