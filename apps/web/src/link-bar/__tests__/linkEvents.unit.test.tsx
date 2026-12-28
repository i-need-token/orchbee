// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { linkEvents, type LinkChoice } from '../linkEvents';

afterEach(cleanup);

describe('linkEvents', () => {
	// Around a conversation's links the same keys send what the person has yet to send.
	it('keeps an Enter that opens a link from what the keys do around it', () => {
		const around = vi.fn<() => void>();
		const follow = vi.fn<(choice: LinkChoice) => void>();
		const events = linkEvents(follow);
		render(
			<div onKeyDown={around}>
				<a href='https://example.com' onClick={events.onClick} onKeyDown={events.onKeyDown}>
					A page
				</a>
			</div>,
		);
		const link = screen.getByRole('link');

		// Prevented as it is pressed and as long as it is down, so the browser goes nowhere either.
		expect(fireEvent.keyDown(link, { ctrlKey: true, key: 'Enter' })).toBe(false);
		expect(fireEvent.keyDown(link, { ctrlKey: true, key: 'Enter', repeat: true })).toBe(false);
		expect(follow).toHaveBeenCalledTimes(1);
		expect(around).not.toHaveBeenCalled();
	});
});
