import type { VirtualTreeFindMatchType } from '../../virtual-tree';

/** Characters a glob reads as its own, which a pattern typed into find means as written. */
const GLOB_CHARACTERS: ReadonlySet<string> = new Set(['*', '?', '[', '{', '}']);

/**
 * One character of a pattern as a glob that matches it in either case: a bracket of its cases, or
 * the character itself when it has no other case. A glob character stands for itself in brackets;
 * a backslash, which rg reads as an escape outside Windows and no Windows name holds, is any one
 * character.
 */
function globCharacter(character: string): string {
	if (character === '\\') return '?';
	if (character === ']') return '[]]';
	if (GLOB_CHARACTERS.has(character)) return `[${character}]`;
	const cases = new Set(
		[character, character.toLowerCase(), character.toUpperCase()].filter(
			(each) => each.length === 1,
		),
	);
	return cases.size > 1 ? `[${[...cases].join('')}]` : character;
}

/**
 * The glob of one path segment that VS Code's Explorer find looks for: the pattern's characters in
 * order with anything between them for `fuzzy`, `*a*b*`, or together for `contiguous`, `*ab*`, in
 * either case, as its file search reads them with `ignoreGlobCase`. The backend's file lists match
 * globs with case, so the glob itself spells both cases. Unlike VS Code, a glob character in the
 * pattern means itself, as the tree's own find reads the rows' names.
 */
export function explorerFindSegmentGlob(
	pattern: string,
	matchType: VirtualTreeFindMatchType,
): string {
	const characters = Array.from(pattern, globCharacter);
	return matchType === 'fuzzy' ? `*${characters.join('*')}*` : `*${characters.join('')}*`;
}

/**
 * Whether a folder's name matches the segment glob of a pattern, as VS Code's Explorer find keeps a
 * folder above the files its folder search reported only when the folder's own name matches.
 */
export function matchesExplorerFindSegment(
	name: string,
	pattern: string,
	matchType: VirtualTreeFindMatchType,
): boolean {
	const target = name.toLowerCase();
	const query = pattern.toLowerCase();
	if (matchType === 'contiguous') return target.includes(query);
	let from = 0;
	for (const character of query) {
		const at = target.indexOf(character, from);
		if (at < 0) return false;
		from = at + character.length;
	}
	return true;
}
