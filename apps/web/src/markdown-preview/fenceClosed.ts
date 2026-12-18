import type { Token } from 'markdown-it';

/**
 * Whether a code block's closing fence is written. Its lines are the fence that opens it, its
 * content, and the fence that closes it once that is written; a block that ends with the text, or
 * with the list or quote it is in, has no closing fence. A block whose lines are not known counts
 * as closed.
 */
export function fenceClosed(token: Token): boolean {
	if (token.map === null) return true;
	const [start, end] = token.map;
	const { content } = token;
	const contentLines =
		content === '' ? 0 : content.split('\n').length - (content.endsWith('\n') ? 1 : 0);
	return end - start > contentLines + 1;
}
