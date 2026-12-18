/** The most characters of the Agent's unsent text that a reason quotes. */
const QUOTED = 60;

/**
 * The text the Agent's own input box holds, as a reason quotes it: its first row that holds
 * anything, cut short where it runs long or more rows follow; empty where no row holds anything.
 */
export function quotedDraft(text: string): string {
	const rows = text
		.split('\n')
		.map((row) => row.trim())
		.filter((row) => row !== '');
	const first = Array.from(rows[0] ?? '');
	if (first.length <= QUOTED && rows.length <= 1) return first.join('');
	return `${first.slice(0, QUOTED).join('').trimEnd()}…`;
}
