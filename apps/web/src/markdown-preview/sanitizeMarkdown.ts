import DOMPurify, { type Config } from 'dompurify';

import {
	MARKDOWN_ATTRIBUTES,
	MARKDOWN_ELEMENTS,
	MARKDOWN_FLAGS,
	MARKDOWN_SOURCES,
} from './markdown-markup';

/** Web addresses, e-mail addresses, Windows drive paths, and anything without a scheme. */
const ADDRESS = /^(?:(?:https?|mailto):|[a-z]:(?:[\\/]|%5c)|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/iu;

/** An instance of its own, whose configuration and hooks no one else in the page changes. */
const purify = DOMPurify(window);

const CONFIGURATION: Config & { readonly RETURN_DOM_FRAGMENT: true } = {
	ALLOWED_ATTR: [...MARKDOWN_ATTRIBUTES.keys(), ...MARKDOWN_FLAGS, ...MARKDOWN_SOURCES],
	ALLOWED_NAMESPACES: ['http://www.w3.org/1999/xhtml'],
	ALLOWED_TAGS: [...MARKDOWN_ELEMENTS],
	ALLOWED_URI_REGEXP: ADDRESS,
	ALLOW_ARIA_ATTR: false,
	ALLOW_DATA_ATTR: false,
	RETURN_DOM_FRAGMENT: true,
	// A heading may be anchored at a name the document or a form has, such as `links`, and no name
	// reaches the page.
	SANITIZE_DOM: false,
};

/**
 * Keeps only what the preview may show of HTML that Markdown rendered to, or of nodes that a document
 * apart from the page parsed from it. The result belongs to an inert document, so nothing in it loads
 * or runs; the preview builds its own elements from it.
 */
export function sanitizeMarkdown(dirty: Node | string): DocumentFragment {
	return purify.sanitize(dirty, CONFIGURATION);
}
