/**
 * Compares names ignoring case, spacing and punctuation, so `Claude Code` names `claude-code`. A name
 * of symbols alone, such as an emoji, is compared as it is.
 */
export function workbenchNameKey(name: string): string {
	return name.replaceAll(/[^\p{Alphabetic}\p{N}]/gu, '').toLowerCase() || name;
}
