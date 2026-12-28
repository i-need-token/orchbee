import { describe, expect, it } from 'vitest';

import { cameOutOfAgent, followAgentDraft, keptCopy } from '../agent-draft';

describe("a text left in the Agent's own input box", () => {
	it('follows the Agent until it comes out of there, and stays the person’s then', () => {
		const taken = followAgentDraft(
			keptCopy(null),
			{ text: 'fix the cart' },
			{ empty: true, text: '' },
		);
		expect(taken.text).toBe('fix the cart');
		const box = { empty: false, text: 'fix the cart' };
		// Sent or cleared in the terminal, it leaves the box here too.
		expect(followAgentDraft(taken.copy, null, box).text).toBe('');
		// Made room there for something else, it is only here.
		const own = cameOutOfAgent(taken.copy, ['fix the  cart']);
		expect(followAgentDraft(own, null, box).text).toBeNull();
		expect(followAgentDraft(own, { text: '/model' }, box).text).toBeNull();
	});

	it('is forgotten once the Agent’s box is empty, so that the same words may come back as news', () => {
		const taken = followAgentDraft(
			keptCopy(null),
			{ text: 'fix the cart' },
			{ empty: true, text: '' },
		);
		const dropped = followAgentDraft(
			taken.copy,
			{ text: 'fix the cart' },
			{ empty: true, text: '' },
		);
		expect(dropped.copy.had).toBe('fix the cart');
		expect(followAgentDraft(dropped.copy, null, { empty: true, text: '' }).copy.had).toBeNull();
	});
});
