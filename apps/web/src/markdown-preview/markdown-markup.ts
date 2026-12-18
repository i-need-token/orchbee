/**
 * The elements Markdown and the HTML in it may show, which are VS Code's for basic markup; an input
 * shows only as a checkbox that cannot be changed, as a task list's.
 */
export const MARKDOWN_ELEMENTS: ReadonlySet<string> = new Set(
	(
		'a abbr b bdo blockquote br caption cite code col colgroup dd del details dfn div dl dt em ' +
		'figcaption figure h1 h2 h3 h4 h5 h6 hr i img input ins kbd li mark ol p pre q rp rt ruby s ' +
		'samp small span strike strong sub summary sup table tbody td tfoot th thead time tr tt u ul ' +
		'var wbr'
	).split(' '),
);

/**
 * The attributes those elements keep as they are written, and the React property each sets: none
 * that runs, styles, loads or names anything in the page. A place that links go to becomes data.
 */
export const MARKDOWN_ATTRIBUTES: ReadonlyMap<string, string> = new Map([
	['abbr', 'abbr'],
	['align', 'align'],
	['cite', 'cite'],
	['colspan', 'colSpan'],
	['data-end-line', 'data-end-line'],
	['data-line', 'data-line'],
	['datetime', 'dateTime'],
	['dir', 'dir'],
	['lang', 'lang'],
	['name', 'data-fragment'],
	['rowspan', 'rowSpan'],
	['scope', 'scope'],
	['span', 'span'],
	['start', 'start'],
	['title', 'title'],
	['type', 'type'],
	['valign', 'vAlign'],
	['value', 'value'],
	['width', 'width'],
	// After the name, which it goes before where an element has both.
	['id', 'data-fragment'],
]);

/** The attributes those elements keep that are set by being there. */
export const MARKDOWN_FLAGS: readonly string[] = ['checked', 'open', 'reversed'];

/**
 * The attributes that the preview reads to build its own links, images and code blocks; a code block
 * whose closing fence is not written yet is `data-unclosed`.
 */
export const MARKDOWN_SOURCES: readonly string[] = [
	'alt',
	'data-language',
	'data-unclosed',
	'height',
	'href',
	'src',
];
