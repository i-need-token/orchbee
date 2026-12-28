import type { AgentScreenRow } from './agent-screen';

/** The rows as plain text, without the spaces that fill a row up to its end. */
export function screenText(rows: readonly AgentScreenRow[]): string {
	return rows
		.map((row) =>
			row
				.map(({ text }) => text)
				.join('')
				.trimEnd(),
		)
		.join('\n');
}
