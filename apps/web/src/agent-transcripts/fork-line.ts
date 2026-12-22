import { z } from 'zod';

/** The type of the line, which no Agent writes. */
const TYPE = 'orchbee.fork';

const line = z.object({ conversation: z.string(), type: z.literal(TYPE) });

/**
 * A line of Orchbee's own in the record it reads of a forked conversation: what comes before it is
 * the conversation `conversation`, and what comes after it is the fork.
 */
export function forkLine(conversation: string): string {
	return `${JSON.stringify({ conversation, type: TYPE })}\n`;
}

/** The conversation a line of the record says it left there; null for a line of the Agent's. */
export function forkedFrom(value: unknown): string | null {
	const parsed = line.safeParse(value);
	return parsed.success ? parsed.data.conversation : null;
}
