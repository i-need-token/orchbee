/** Compares names ignoring case, spacing and punctuation, so `Claude Code` names `claude-code`. */
export function workbenchNameKey(name: string): string {
	return name.replaceAll(/[^\p{Alphabetic}\p{N}]/gu, '').toLowerCase();
}
