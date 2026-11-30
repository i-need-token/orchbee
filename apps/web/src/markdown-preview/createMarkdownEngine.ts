import MarkdownIt, { type StateBlock, type Token } from 'markdown-it';

import { headingAnchors } from './headingAnchors';
import { parseFrontMatter, type FrontMatterValue } from './parseFrontMatter';

/** Turns Markdown into HTML, which is not safe to show: only `sanitizeMarkdown` reads it. */
export type RenderMarkdown = (text: string) => string;

const FRONT_MATTER = 'front_matter';
const FRONT_MATTER_MARK = '---';

/** A heading's text, as VS Code takes it for the heading's anchor. */
function plainText(token: Token): string {
	if (token.children !== null) return token.children.map(plainText).join('');
	return token.type === 'text' || token.type === 'code_inline' ? token.content : '';
}

/** The tokens' lines, headings' anchors and cells' alignment, as attributes the preview reads. */
function markTokens(tokens: readonly Token[]): void {
	const anchor = headingAnchors();
	for (const [index, token] of tokens.entries()) {
		if (token.map !== null && token.type !== 'inline') {
			token.attrSet('data-line', String(token.map[0]));
			token.attrSet('dir', 'auto');
		}
		const inline = tokens[index + 1];
		if (token.type === 'heading_open' && inline !== undefined) {
			token.attrSet('id', anchor(plainText(inline)));
		}
		const alignment = /^text-align:(?<align>center|left|right)$/u.exec(
			token.attrGet('style') ?? '',
		);
		const align = alignment?.groups?.['align'];
		if (align !== undefined) {
			token.attrs = (token.attrs ?? []).filter(([name]) => name !== 'style');
			token.attrSet('align', align);
		}
	}
}

/** The line of `state`'s source from its first column, or null where it is indented. */
function unindentedLine(state: StateBlock, line: number): string | null {
	if (state.tShift[line] !== 0) return null;
	return state.src.slice(state.bMarks[line], state.eMarks[line]).trimEnd();
}

/** Front matter: YAML between two lines of `---`, the first of them the document's first line. */
function frontMatter(state: StateBlock, start: number, end: number, silent: boolean): boolean {
	if (start !== 0 || unindentedLine(state, start) !== FRONT_MATTER_MARK) return false;
	let last = start + 1;
	while (last < end && unindentedLine(state, last) !== FRONT_MATTER_MARK) last += 1;
	if (last >= end) return false;
	if (silent) return true;
	const token = state.push(FRONT_MATTER, '', 0);
	token.block = true;
	token.content = state.src.slice(state.bMarks[start + 1], state.bMarks[last]);
	state.line = last + 1;
	return true;
}

/**
 * VS Code's Markdown for its preview: CommonMark with tables and strikethrough, raw HTML, and links
 * for what is written as a URI, each block naming the source line it starts at. `frontMatterLabel`
 * titles the table front matter shows as.
 */
export function createMarkdownEngine(frontMatterLabel: string): RenderMarkdown {
	const engine = new MarkdownIt({ html: true, linkify: true });
	const { escapeHtml, unescapeAll } = engine.utils;
	engine.linkify.set({ fuzzyLink: false });

	const validateLink = engine.validateLink.bind(engine);
	engine.validateLink = (link) => validateLink(link) || /^data:image\/.*?;/u.test(link);

	engine.block.ruler.before('fence', FRONT_MATTER, frontMatter, {
		alt: ['paragraph', 'reference', 'blockquote', 'list'],
	});
	engine.core.ruler.push('preview_marks', (state) => markTokens(state.tokens));

	const shown = (value: FrontMatterValue): string => {
		if (value.kind === 'text') return escapeHtml(value.text);
		if (value.kind === 'code') return `<code>${escapeHtml(value.text)}</code>`;
		return value.values.length === 0
			? ''
			: `<ul>${value.values.map((item) => `<li>${shown(item)}</li>`).join('')}</ul>`;
	};
	engine.renderer.rules[FRONT_MATTER] = (tokens, index) => {
		const content = tokens[index]?.content ?? '';
		const title = escapeHtml(frontMatterLabel);
		const entries = parseFrontMatter(content);
		if (entries === null) {
			return `<pre title="${title}"><code data-language="yaml">${escapeHtml(content)}</code></pre>\n`;
		}
		if (entries.length === 0) return '';
		const rows = entries.map(
			([key, value]) => `<tr><th>${escapeHtml(key)}</th><td>${shown(value)}</td></tr>`,
		);
		return `<table title="${title}"><tbody>${rows.join('')}</tbody></table>\n`;
	};

	// The block's own element carries the lines it spans, so that a place inside it can be named.
	engine.renderer.rules.fence = (tokens, index) => {
		const token = tokens[index];
		if (token === undefined) return '';
		const language = unescapeAll(token.info).trim().split(/\s+/u)[0] ?? '';
		const line = Number(token.attrGet('data-line') ?? 0);
		const endLine = line + token.content.split('\n').length - 1;
		return (
			`<pre dir="auto" data-line="${line}" data-end-line="${endLine}">` +
			`<code data-language="${escapeHtml(language)}">${escapeHtml(token.content)}</code></pre>\n`
		);
	};
	// Raw HTML carries no attributes of its own, so an empty element before it names its line.
	const { html_block: htmlBlock } = engine.renderer.rules;
	engine.renderer.rules.html_block = (tokens, index, options, env, self) => {
		const token = tokens[index];
		const mark = token === undefined ? '' : `<div${self.renderAttrs(token)}></div>\n`;
		return mark + (htmlBlock?.(tokens, index, options, env, self) ?? '');
	};

	return (text) => engine.render(text);
}
