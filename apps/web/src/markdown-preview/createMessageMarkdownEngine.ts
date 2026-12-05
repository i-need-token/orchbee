import MarkdownIt from 'markdown-it';

import type { RenderMarkdown } from './createMarkdownEngine';

/**
 * Markdown for a message an Agent wrote: CommonMark with tables and strikethrough, and links for
 * what is written as a URI. HTML in a message shows as the text it is, since an Agent writes it as
 * part of what it says rather than as markup to show.
 */
export function createMessageMarkdownEngine(): RenderMarkdown {
	const engine = new MarkdownIt({ html: false, linkify: true });
	const { escapeHtml, unescapeAll } = engine.utils;
	engine.linkify.set({ fuzzyLink: false });
	// The block names its language where the code block that shows it looks for it.
	engine.renderer.rules.fence = (tokens, index) => {
		const token = tokens[index];
		if (token === undefined) return '';
		const language = unescapeAll(token.info).trim().split(/\s+/u)[0] ?? '';
		return `<pre dir="auto"><code data-language="${escapeHtml(language)}">${escapeHtml(token.content)}</code></pre>\n`;
	};
	return (text) => engine.render(text);
}
