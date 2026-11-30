import type { VirtualTreeFindMatchType } from '../../virtual-tree';

/**
 * The glob of one name that VS Code's Explorer find looks for: the pattern's characters in order with
 * anything between them for `fuzzy`, `*a*b*`, or together for `contiguous`, `*ab*`. The pattern is part
 * of the glob, so a glob's own characters in it, such as `*` and `?`, match as a glob reads them.
 */
export function explorerFindGlob(pattern: string, matchType: VirtualTreeFindMatchType): string {
	const characters = Array.from(pattern.toLowerCase());
	return `*${characters.join(matchType === 'fuzzy' ? '*' : '')}*`;
}
