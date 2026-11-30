/** A value of front matter as the preview shows it: text, a list, or code for what nests deeper. */
export type FrontMatterValue =
	| { readonly kind: 'code'; readonly text: string }
	| { readonly kind: 'list'; readonly values: readonly FrontMatterValue[] }
	| { readonly kind: 'text'; readonly text: string };

type FrontMatterEntry = readonly [key: string, value: FrontMatterValue];

// A document comes from anywhere, so no pattern may try one run of text in more ways than one.
/** A key, quoted or plain, and what stands after its colon. */
const PAIR =
	/^("(?:[^"\\]|\\.)*"\s*|'(?:[^']|'')*'\s*|[^\s"'#&*!|>%@`,[\]{}?:-][^#:]*|-[^\s#:][^#:]*):(?:\s+(.*))?$/su;
const ITEM = /^\s*-(?:\s+(.*))?$/su;
const BLOCK_SCALAR = /^([|>])[+-]?[1-9]?[+-]?(?:\s+#.*)?$/su;
const QUOTED = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')(?:\s+#.*)?$/su;
const FLOW_ITEM =
	/\s*(?:("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')\s*|([^\s,[\]{}"'][^,[\]{}]*))?(?:,|$)/suy;

const text = (value: string): FrontMatterValue => ({ kind: 'text', text: value });
const code = (value: string): FrontMatterValue => ({ kind: 'code', text: value });

const indentOf = (line: string): number => line.length - line.trimStart().length;
const isEmpty = (line: string): boolean => /^\s*(?:#|$)/u.test(line);

/** The lines without the indentation they share, up to the last that holds text. */
function dedent(lines: readonly string[]): string {
	const shared = lines.reduce(
		(least, line) => (line.trim() === '' ? least : Math.min(least, indentOf(line))),
		Infinity,
	);
	return lines
		.map((line) => line.slice(shared).trimEnd())
		.join('\n')
		.trimEnd();
}

/** The text of one whole quoted scalar; null for any other. */
function unquoted(value: string): string | null {
	const quoted = QUOTED.exec(value)?.[1];
	if (quoted === undefined) return null;
	if (quoted.startsWith("'")) return quoted.slice(1, -1).replaceAll("''", "'");
	try {
		const parsed: unknown = JSON.parse(quoted);
		return typeof parsed === 'string' ? parsed : null;
	} catch {
		return null;
	}
}

/** The items of a flow list's inside, split at the commas outside quotes; null where one nests. */
function flowItems(inside: string): readonly string[] | null {
	const items: string[] = [];
	const item = new RegExp(FLOW_ITEM);
	while (item.lastIndex < inside.length) {
		const match = item.exec(inside);
		if (match === null) return null;
		const written = match[1] ?? match[2];
		if (written !== undefined) items.push(written.trim());
	}
	return items;
}

/** A value written on one line; null for YAML beyond scalars and flow collections. */
function inlineValue(written: string): FrontMatterValue | null {
	if (/^["']/u.test(written)) {
		const quoted = unquoted(written);
		return quoted === null ? null : text(quoted);
	}
	const value = written.replace(/(?:^|\s)#.*$/su, '').trim();
	if (value === '' || value === '~' || value === 'null') return text('');
	if (value.startsWith('{')) return code(value);
	if (value.startsWith('[')) {
		const items = value.endsWith(']') ? flowItems(value.slice(1, -1)) : null;
		const values = items?.map(inlineValue) ?? null;
		if (values === null) return code(value);
		const read = values.filter((item) => item !== null);
		return read.length === values.length ? { kind: 'list', values: read } : null;
	}
	// Anchors, aliases, tags and reserved characters, and a mapping within a plain scalar.
	if (/^[&*!%@`|>]/u.test(value) || /:(?:\s|$)/u.test(value)) return null;
	return text(value);
}

/** The value below a key that has none on its own line: a list, or what nests deeper as it stands. */
function nestedValue(lines: readonly string[]): FrontMatterValue {
	const written = lines.filter((line) => !isEmpty(line));
	const indent = indentOf(written[0] ?? '');
	const values: FrontMatterValue[] = [];
	for (const line of written) {
		const item = indentOf(line) === indent ? ITEM.exec(line) : null;
		const value = item === null ? null : inlineValue(item[1] ?? '');
		if (value === null) return code(dedent(lines));
		values.push(value);
	}
	return values.length === 0 ? text('') : { kind: 'list', values };
}

/** A block scalar's text: its lines as they are for `|`, and folded into paragraphs for `>`. */
function blockScalar(style: string | undefined, lines: readonly string[]): FrontMatterValue {
	if (lines.every((line) => line.trim() === '')) return text('');
	const dedented = dedent(lines);
	return text(style === '|' ? dedented : dedented.replace(/(?<!\n)\n(?!\n)/gu, ' '));
}

/**
 * The entries of front matter, in order, or null for YAML beyond what it commonly holds: a mapping
 * whose values are scalars or lists of them. What nests deeper shows as its own source, as VS Code
 * shows it as YAML.
 */
export function parseFrontMatter(content: string): readonly FrontMatterEntry[] | null {
	const lines = content.split(/\r?\n/u);
	const entries: FrontMatterEntry[] = [];
	for (let index = 0; index < lines.length;) {
		const line = lines[index] ?? '';
		index += 1;
		if (isEmpty(line)) continue;
		const pair = PAIR.exec(line.trimEnd());
		if (pair === null) return null;
		const [, writtenKey = '', rest = ''] = pair;
		const name = writtenKey.trimEnd();
		const key = /^["']/u.test(name) ? unquoted(name) : name;
		if (key === null) return null;
		const scalar = BLOCK_SCALAR.exec(rest);
		const bare = scalar === null && isEmpty(rest);
		const start = index;
		for (; index < lines.length; index += 1) {
			const next = lines[index] ?? '';
			const indented = next.trim() === '' || indentOf(next) > 0;
			// A list may stand at its key's own indentation, and comments anywhere but in a block scalar.
			const listed = bare && ITEM.test(next);
			if (!indented && !listed && (scalar !== null || !next.startsWith('#'))) break;
		}
		const below = lines.slice(start, index);
		let value: FrontMatterValue | null;
		if (scalar !== null) {
			value = blockScalar(scalar[1], below);
		} else if (bare) {
			value = nestedValue(below);
		} else {
			const continued = below.filter((next) => !isEmpty(next)).map((next) => next.trim());
			value = inlineValue([rest, ...continued].join(' '));
		}
		if (value === null) return null;
		entries.push([key, value]);
	}
	return entries;
}
