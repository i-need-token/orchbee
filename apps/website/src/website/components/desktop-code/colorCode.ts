/** What a part of a line of code is, by the syntax colors the product gives it. */
type CodeRole = 'comment' | 'constant' | 'keyword' | 'string' | 'type' | 'variable';

/** A part of a line in one color; `changed` marks what a change touched in it. */
export interface CodePart {
	readonly text: string;
	readonly role?: CodeRole;
	readonly changed: boolean;
}

const KEYWORDS = new Set(
	'const else export for from function if import let new number of return string type'.split(' '),
);

// The colors the product's editor gives pairs of brackets, by how deep they stand.
const BRACKETS: readonly CodeRole[] = ['type', 'keyword', 'variable'];

const TOKENS =
	/(?<mark>[⟦⟧])|(?<comment>\/\/.*|\/\*.*?\*\/)|(?<string>'[^']*')|(?<constant>\b\d[\d.]*\b)|(?<word>[\w$]+)|(?<bracket>[()[\]{}])|[^\w$'()[\]{}⟦⟧/]+|\//gu;

/** Colors lines of TypeScript as the product's editor does. `⟦` and `⟧` stand around what a change
 * touched in a line. */
export function colorCode(lines: readonly string[]): readonly (readonly CodePart[])[] {
	let depth = 0;
	return lines.map((line) => {
		const parts: CodePart[] = [];
		let changed = false;
		const add = (text: string, role?: CodeRole): void => {
			parts.push({ text, changed, ...(role && { role }) });
		};
		for (const { 0: text, groups = {} } of line.matchAll(TOKENS)) {
			if (groups['mark'] !== undefined) changed = text === '⟦';
			else if (groups['comment'] !== undefined) add(text, 'comment');
			else if (groups['string'] !== undefined) add(text, 'string');
			else if (groups['constant'] !== undefined) add(text, 'constant');
			else if (groups['bracket'] !== undefined) {
				const closes = ')]}'.includes(text);
				if (closes) depth -= 1;
				add(text, BRACKETS[Math.max(0, depth) % BRACKETS.length]);
				if (!closes) depth += 1;
			} else if (KEYWORDS.has(text)) add(text, 'keyword');
			else if (/^[A-Z]/u.test(text)) add(text, 'type');
			else add(text);
		}
		return parts;
	});
}
