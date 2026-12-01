import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TreeHover, type TreeHoverTarget } from '../TreeHover';

type Target = TreeHoverTarget<string, string>;

function target(key: string, kind: Target['kind']): Target {
	const row = { element: key, key } as Target['row'];
	return { element: { tagName: key } as Element, kind, row };
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

function createHover(): { hover: TreeHover<string, string>; shown: () => string | null } {
	const hover = new TreeHover<string, string>({
		contentOf: ({ row }) => (row.key === 'bare' ? null : row.key),
		delay: 500,
	});
	return {
		hover,
		shown: () => {
			const view = hover.getSnapshot();
			return view?.open === true ? String(view.content) : null;
		},
	};
}

describe('the hover of a tree', () => {
	it('waits out its delay on each row, however the pointer moves there', () => {
		const { hover, shown } = createHover();
		const [a, b] = [target('a', 'text'), target('b', 'text')];
		hover.pointerOn(a, 10);
		vi.advanceTimersByTime(400);
		hover.pointerOn(a, 20);
		vi.advanceTimersByTime(99);
		expect(shown()).toBeNull();
		vi.advanceTimersByTime(1);
		expect(shown()).toBe('a');
		expect(hover.getSnapshot()?.pointerX).toBe(20);
		// The row before goes while the next one's still waits.
		hover.pointerOn(b, 10);
		vi.advanceTimersByTime(200);
		expect(shown()).toBeNull();
		vi.advanceTimersByTime(300);
		expect(shown()).toBe('b');
	});

	it('shows nothing for a row without one, and nothing once the pointer left', () => {
		const { hover, shown } = createHover();
		hover.pointerOn(target('bare', 'card'), 0);
		vi.advanceTimersByTime(1000);
		expect(hover.getSnapshot()).toBeNull();
		hover.pointerOn(target('a', 'text'), 0);
		hover.pointerOn(null, 0);
		vi.advanceTimersByTime(1000);
		expect(shown()).toBeNull();
	});

	it('keeps a card the pointer reached, whichever is heard of first', () => {
		const { hover, shown } = createHover();
		hover.pointerOn(target('a', 'card'), 0);
		vi.advanceTimersByTime(500);
		hover.pointerInside(true);
		hover.pointerOn(null, 0);
		vi.advanceTimersByTime(1000);
		expect(shown()).toBe('a');
		hover.pointerInside(false);
		vi.advanceTimersByTime(199);
		expect(shown()).toBe('a');
		vi.advanceTimersByTime(1);
		expect(shown()).toBeNull();
	});

	it('shows the next card at once while one shows, or has just been left', () => {
		const { hover, shown } = createHover();
		hover.pointerOn(target('a', 'card'), 0);
		vi.advanceTimersByTime(500);
		hover.pointerOn(target('b', 'card'), 0);
		expect(shown()).toBe('b');
		hover.pointerOn(null, 0);
		vi.advanceTimersByTime(199);
		hover.pointerOn(target('c', 'card'), 0);
		expect(shown()).toBe('c');
	});

	it('stays away once dismissed until the pointer has been elsewhere', () => {
		const { hover, shown } = createHover();
		const a = target('a', 'text');
		hover.pointerOn(a, 0);
		hover.dismiss();
		hover.pointerOn(a, 5);
		vi.advanceTimersByTime(1000);
		expect(shown()).toBeNull();
		hover.pointerOn(null, 0);
		hover.pointerOn(a, 0);
		vi.advanceTimersByTime(500);
		expect(shown()).toBe('a');
	});

	it('leaves one the keyboard asked for until it is dismissed', () => {
		const { hover, shown } = createHover();
		hover.showFor(target('a', 'card'));
		expect(shown()).toBe('a');
		expect(hover.getSnapshot()?.pointerX).toBeNull();
		hover.pointerOn(target('b', 'card'), 0);
		hover.pointerOn(null, 0);
		vi.advanceTimersByTime(1000);
		expect(shown()).toBe('a');
		hover.dismiss();
		expect(shown()).toBeNull();
	});
});
