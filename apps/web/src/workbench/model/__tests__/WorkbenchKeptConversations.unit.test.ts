import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import { describe, expect, it } from 'vitest';

import type { ConversationContent } from '../../../agent-conversation-model';
import { WorkbenchKeptConversations } from '../WorkbenchKeptConversations';

const TERMINALS = Array.from({ length: 40 }, (_, at) => `terminal-${at}` as TerminalPresentationId);
const SHOWN = {
	elsewhere: null,
	id: 'conversation',
	provider: 'antigravity',
	workspace: null,
} as const;
/** The most characters all of them together may hold, far below what a window's memory should grow by. */
const MOST = 20_000_000;

/** So many outputs of a million characters that were in sight. */
function outputs(count: number): Map<string, ConversationContent> {
	const text = 'x'.repeat(1_000_000);
	return new Map(
		Array.from({ length: count }, (_, at) => [`output-${at}`, { kind: 'read', text }]),
	);
}

describe('the conversations a window keeps', () => {
	it('are those shown last, as many as hold no more than its share together', () => {
		const kept = new WorkbenchKeptConversations();
		const { end: length } = kept.text;
		for (const terminal of TERMINALS) {
			kept.keep(terminal, { ...SHOWN, conversation: { length }, sight: null });
		}
		const there = TERMINALS.filter((terminal) => kept.take(terminal) !== null);
		expect(there.length).toBeGreaterThan(1);
		expect(there.length * length).toBeLessThan(MOST);
		expect(there).toEqual(TERMINALS.slice(-there.length));
	});

	it('hold no more of what was in sight in them than that either', () => {
		const kept = new WorkbenchKeptConversations();
		for (const terminal of TERMINALS) {
			const sight = {
				contents: outputs(4),
				files: new Map(),
				links: new Map(),
				pictures: outputs(4),
			};
			kept.keep(terminal, { ...SHOWN, conversation: { length: 1 }, sight });
		}
		let held = 0;
		for (const terminal of TERMINALS) {
			const sight = kept.take(terminal)?.sight ?? null;
			for (const texts of [sight?.contents, sight?.pictures]) {
				for (const content of texts?.values() ?? []) {
					held += content.kind === 'read' ? content.text.length : 0;
				}
			}
		}
		expect(held).toBeGreaterThan(0);
		expect(held).toBeLessThan(MOST);
	});
});
