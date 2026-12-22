import MarkdownIt, { type Token } from 'markdown-it';

import { alignTableCell } from './alignTableCell';
import type { RenderMarkdown } from './createMarkdownEngine';
import { fenceClosed } from './fenceClosed';

/** A task list item's mark, as GitHub reads it: a box, checked or not, then a space. */
const TASK = /^\[(?<mark>[ xX])\][ \t]/u;
/** A file's address, by its machine, which a local file's leaves empty, and its path. */
const FILE_ADDRESS = /^file:\/\/(?<host>[^/]*)(?<path>\/.*)$/iu;
/** The path of a file's address on a drive, which starts with a slash before the drive's letter. */
const DRIVE_PATH = /^\/[a-z](?::|%3a)(?:\/|%5c)/iu;

/**
 * The path a link to a file's address names, as an Agent writes a link to a file it names, which a
 * message opens as it opens its other links to files; any other link as it is.
 */
function linkedPath(href: string): string {
	const file = FILE_ADDRESS.exec(href)?.groups;
	if (file === undefined) return href;
	const { host = '', path = '' } = file;
	if (DRIVE_PATH.test(path)) return path.slice(1);
	return host === '' || host.toLowerCase() === 'localhost' ? path : `//${host}${path}`;
}

/** A link's or an image's address as a path where it names a file by its `file:` address. */
function linkFile(token: Token): void {
	const name = token.type === 'image' ? 'src' : 'href';
	const address = token.attrGet(name);
	if (address !== null && (token.type === 'image' || token.type === 'link_open')) {
		token.attrSet(name, linkedPath(address));
	}
}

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
 * writes it as part of what it says rather than as markup to show. A line it broke stays broken, as
 * in its own terminal, since it breaks one to say something and never to wrap its text. A link to a
 * file's `file:` address links to the file's path.
 */
export function createMessageMarkdownEngine(): RenderMarkdown {
	const engine = new MarkdownIt({ breaks: true, html: false, linkify: true });
	const { escapeHtml, unescapeAll } = engine.utils;
	const validLink = engine.validateLink.bind(engine);
	engine.validateLink = (url) => FILE_ADDRESS.test(url.trim()) || validLink(url);
	engine.linkify.set({ fuzzyLink: false });
	engine.core.ruler.push('message_marks', (state) => {
		for (const [index, token] of state.tokens.entries()) {
			alignTableCell(token);
			if (token.type === 'inline') {
				markTask(state.tokens, index, () => new state.Token('html_inline', '', 0));
				for (const child of token.children ?? []) linkFile(child);
			}
		}
	});
	// The block names its language, and whether it is closed yet, where the code block that shows it
	// looks for them.
	engine.renderer.rules.fence = (tokens, index) => {
		const token = tokens[index];
		if (token === undefined) return '';
		const language = unescapeAll(token.info).trim().split(/\s+/u)[0] ?? '';
		const unclosed = fenceClosed(token) ? '' : ' data-unclosed';
		return `<pre dir="auto"><code data-language="${escapeHtml(language)}"${unclosed}>${escapeHtml(token.content)}</code></pre>\n`;
	};
	return (text) => engine.render(text);
}
