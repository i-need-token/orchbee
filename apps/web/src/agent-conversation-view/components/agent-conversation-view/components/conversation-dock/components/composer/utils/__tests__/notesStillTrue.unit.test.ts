import { describe, expect, it } from 'vitest';

import type { ComposerNote } from '../../types/composer-parts';
import { notesStillTrue } from '../notesStillTrue';

function noted(id: number, cause: ComposerNote['cause']): ComposerNote {
	return { action: null, cause, id, seen: false, text: `Note ${String(id)}`, tone: 'error' };
}

describe('the notes above the input box', () => {
	it('keep one about what stands in the way until the box saw it stand, then leave once it is over', () => {
		const page = noted(1, 'agent-screen');
		// The Agent refused for a page this window has yet to read: the note stays.
		const unread = [page];
		expect(notesStillTrue(unread, () => false)).toBe(unread);
		const seen = notesStillTrue(unread, () => true);
		expect(seen).toEqual([{ ...page, seen: true }]);
		// While the page stays open, nothing changes.
		expect(notesStillTrue(seen, () => true)).toBe(seen);
		// It closed.
		expect(notesStillTrue(seen, () => false)).toEqual([]);
	});

	it('keep one about what happened once, whatever stands', () => {
		const notSent = [noted(1, null), noted(2, 'turn')];
		const left = notesStillTrue(
			notesStillTrue(notSent, () => true),
			() => false,
		);
		expect(left).toEqual([notSent[0]]);
	});
});
