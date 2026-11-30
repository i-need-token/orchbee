/** What a token of code is, as the design tokens' syntax roles and the invalid token's color name it. */
export type SyntaxRole =
	| 'attribute'
	| 'comment'
	| 'constant'
	| 'invalid'
	| 'keyword'
	| 'string'
	| 'tag'
	| 'type'
	| 'variable';

/**
 * Monarch token types by their leading segments; each also names every longer type, so `string`
 * stands for `string.quote.js`. Types left out, such as delimiters and identifiers, take the color of
 * the text.
 */
export const SYNTAX_ROLES: readonly (readonly [type: string, role: SyntaxRole])[] = [
	['comment', 'comment'],
	['keyword', 'keyword'],
	['string', 'string'],
	['regexp', 'string'],
	['string.escape', 'constant'],
	['regexp.escape', 'constant'],
	['number', 'constant'],
	['constant', 'constant'],
	['type', 'type'],
	['annotation', 'type'],
	['namespace', 'type'],
	['tag', 'tag'],
	['metatag', 'tag'],
	['metatag.content', 'string'],
	['attribute.name', 'attribute'],
	['attribute.value', 'string'],
	['attribute.value.number', 'constant'],
	['attribute.value.unit', 'constant'],
	['attribute.value.hex', 'constant'],
	['key', 'attribute'],
	['string.key', 'attribute'],
	['variable', 'variable'],
	['predefined', 'variable'],
	['markup.changed', 'keyword'],
	['markup.inserted', 'constant'],
	['markup.deleted', 'string'],
	['invalid', 'invalid'],
];

const ROLES: ReadonlyMap<string, SyntaxRole> = new Map(SYNTAX_ROLES);

/** The role of a token of `type`, by the longest of its leading segments that has one. */
export function syntaxRole(type: string): SyntaxRole | null {
	for (let leading = type; leading !== '';) {
		const role = ROLES.get(leading);
		if (role !== undefined) return role;
		const end = leading.lastIndexOf('.');
		leading = end < 0 ? '' : leading.slice(0, end);
	}
	return null;
}
