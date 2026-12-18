import type {
	TerminalPresentationId,
	WorkbenchAgentDraft,
} from '@orchbee/workbench-client-protocol';
import { describe, expect, it, vi } from 'vitest';

import type { LiveReturnedMessage } from '../../../agent-conversation-live';
import type { WorkbenchAgentStartProgress } from '../../types/workbench-agent-conversations';
import type { WorkbenchAgentDraftStart } from '../../types/workbench-agent-start';
import { WorkbenchAgentStarts } from '../WorkbenchAgentStarts';

// Without cards, what the starting Agent asks shows as the Agent draws it.
vi.mock('../../../agent-conversation-live', () => ({
	loadAgentConversationLive: () => new Promise(() => undefined),
}));

const TERMINAL = 'terminal' as TerminalPresentationId;
const DRAFT: WorkbenchAgentDraft = {
	choices: null,
	directory: null,
	machine: 'local',
	providerId: 'antigravity',
};
const FIRST = { sentAt: 1, text: 'Find why the cart total is off by a cent.' };

/**
 * A draft whose start the Session answers with `started`, and whose Agent's screen then reports each
 * step of the first message `report` is given.
 */
function startedDraft(started: WorkbenchAgentDraftStart) {
	let start: WorkbenchAgentStartProgress | null = null;
	let heard = (): void => undefined;
	const returned: LiveReturnedMessage[] = [];
	const starts = new WorkbenchAgentStarts(
		{
			start: () => Promise.resolve(started),
			update: () => Promise.resolve({ kind: 'updated' }),
		},
		{ returnMessage: (_presentationId, message) => returned.push(message) },
		{
			watch: () => ({
				close: () => undefined,
				getSnapshot: () => ({ kind: 'none' }),
				getStart: () => start,
				subscribe: (listener) => {
					heard = listener;
					return () => undefined;
				},
			}),
		},
		() => Promise.resolve({ kind: 'confirmed' }),
		false,
	);
	const report = (next: Partial<WorkbenchAgentStartProgress>): void => {
		start = { kind: 'send', reason: null, rows: null, state: 'starting', ...next };
		heard();
	};
	return { report, returned, starts };
}

describe('WorkbenchAgentStarts', () => {
	it('puts a start whose Agent never ran back to its draft, with what the Agent showed last', async () => {
		const { report, returned, starts } = startedDraft({ kind: 'started' });
		const ended = starts.send(TERMINAL, DRAFT, FIRST);
		await vi.waitFor(() => expect(starts.view(TERMINAL).first?.step).toBe('starting'));
		report({ reason: 'exited', rows: ['Error: model not available.'], state: 'failed' });

		await expect(ended).resolves.toEqual({ kind: 'back', reason: 'exited' });
		expect(starts.view(TERMINAL)).toMatchObject({
			first: null,
			rows: ['Error: model not available.'],
			starting: false,
		});
		// The page shows until the Session puts the draft back in place of the terminal.
		expect(starts.shows(TERMINAL)).toBe(true);
		starts.sawDraft(TERMINAL);
		expect(starts.shows(TERMINAL)).toBe(false);
		expect(returned).toEqual([]);
	});

	it('gives the running Agent’s conversation the first message it refused, or may have taken', async () => {
		const refused = startedDraft({ kind: 'started' });
		const ended = refused.starts.send(TERMINAL, DRAFT, FIRST);
		await vi.waitFor(() => expect(refused.starts.view(TERMINAL).starting).toBe(true));
		refused.report({ reason: 'person-typed', state: 'failed' });
		await expect(ended).resolves.toEqual({ kind: 'running' });
		expect(refused.returned).toEqual([{ refusal: 'person-typed', text: FIRST.text }]);

		const unsure = startedDraft({ kind: 'started' });
		const unsureEnded = unsure.starts.send(TERMINAL, DRAFT, FIRST);
		await vi.waitFor(() => expect(unsure.starts.view(TERMINAL).starting).toBe(true));
		unsure.report({ state: 'unsure' });
		await expect(unsureEnded).resolves.toEqual({ kind: 'running' });
		expect(unsure.returned).toEqual([{ refusal: null, text: FIRST.text }]);
	});

	it('hands over once the Agent takes the first message, giving nothing back', async () => {
		const { report, returned, starts } = startedDraft({ kind: 'started' });
		const ended = starts.send(TERMINAL, DRAFT, FIRST);
		await vi.waitFor(() => expect(starts.view(TERMINAL).starting).toBe(true));
		report({ state: 'waiting' });
		expect(starts.view(TERMINAL)).toMatchObject({ asksAside: true, first: { step: 'asking' } });
		report({ state: 'delivered' });

		await expect(ended).resolves.toEqual({ kind: 'running' });
		expect(starts.shows(TERMINAL)).toBe(false);
		expect(returned).toEqual([]);
	});

	it('keeps the draft where its terminal never started', async () => {
		const { starts } = startedDraft({ kind: 'not-started', reason: 'busy' });

		await expect(starts.send(TERMINAL, DRAFT, FIRST)).resolves.toEqual({
			kind: 'back',
			reason: 'busy',
		});
		// The Presentation never left its draft, so nothing holds the page.
		expect(starts.shows(TERMINAL)).toBe(false);
	});

	it('keeps the text of a start in the terminal that went back, with why, for the box', async () => {
		const { starts } = startedDraft({ kind: 'not-started', reason: 'unavailable' });
		starts.writeText(TERMINAL, 'Draft for the box.');

		await expect(starts.startInTerminal(TERMINAL, DRAFT)).resolves.toEqual({
			kind: 'back',
			reason: 'unavailable',
		});
		expect(starts.readText(TERMINAL)).toBe('Draft for the box.');
		expect(starts.takeReturned(TERMINAL)).toBe('unavailable');
		expect(starts.takeReturned(TERMINAL)).toBeNull();
	});
});
