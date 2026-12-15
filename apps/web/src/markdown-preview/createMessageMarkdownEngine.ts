import MarkdownIt, { type Token } from 'markdown-it';

import { alignTableCell } from './alignTableCell';
import type { RenderMarkdown } from './createMarkdownEngine';

/** A task list item's mark, as GitHub reads it: a box, checked or not, then a space. */
const TASK = /^\[(?<mark>[ xX])\][ \t]/u;

/** A checkbox in place of the mark a task list item's text starts with, where it does. */
function markTask(tokens: readonly Token[], index: number, makeToken: () => Token): void {
	const item = tokens[index - 2];
	const paragraph = tokens[index - 1];
	const first = tokens[index]?.children?.[0];
	if (item?.type !== 'list_item_open' || paragraph?.type !== 'paragraph_open') return;
	if (first?.type !== 'text') return;
	const task = TASK.exec(first.content);
	if (task === null) return;
	first.content = first.content.slice(task[0].length);
	const box = makeToken();
	box.content =
		task.groups?.['mark'] === ' ' ? '<input type="checkbox">' : '<input type="checkbox" checked>';
	tokens[index]?.children?.unshift(box);
}

/**
 * Markdown for a message an Agent wrote: CommonMark with tables, strikethrough and task lists, and
 * links for what is written as a URI. HTML in a message shows as the text it is, since an Agent
 * writes it as part of what it says rather than as markup to show.
 */
export function createMessageMarkdownEngine(): RenderMarkdown {
	const engine = new MarkdownIt({ html: false, linkify: true });
	const { escapeHtml, unescapeAll } = engine.utils;
	engine.linkify.set({ fuzzyLink: false });
	engine.core.ruler.push('message_marks', (state) => {
		for (const [index, token] of state.tokens.entries()) {
			alignTableCell(token);
			if (token.type === 'inline') {
				markTask(state.tokens, index, () => new state.Token('html_inline', '', 0));
			}
		}
	});
	// The block names its language where the code block that shows it looks for it.
	engine.renderer.rules.fence = (tokens, index) => {
		const token = tokens[index];
		if (token === undefined) return '';
		const language = unescapeAll(token.info).trim().split(/\s+/u)[0] ?? '';
		return `<pre dir="auto"><code data-language="${escapeHtml(language)}">${escapeHtml(token.content)}</code></pre>\n`;
	};
	return (text) => engine.render(text);
}
