// @vitest-environment jsdom

import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuTrigger,
} from '../context-menu';

// The primitive reads the platform as it loads, and only on macOS does a menu open on the press.
vi.hoisted(() => {
	Object.defineProperty(navigator, 'platform', { configurable: true, value: 'MacIntel' });
});

/** Presses the right button, lets go of it over the row after `held` ms, and says what was chosen. */
function rightClickSlippingOntoRow(held: number): {
	readonly chosen: number;
	readonly open: boolean;
} {
	const choose = vi.fn<() => void>();
	render(
		<ContextMenu>
			<ContextMenuTrigger>notes.txt</ContextMenuTrigger>
			<ContextMenuContent>
				<ContextMenuItem onClick={choose}>Open file</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>,
	);
	const fire = (
		type: 'contextMenu' | 'mouseUp',
		text: string,
		at: number,
		x: number,
		y: number,
	) => {
		const element = screen.getByText(text);
		const event = createEvent[type](element, { button: 2, clientX: x, clientY: y });
		Object.defineProperty(event, 'timeStamp', { value: at });
		fireEvent(element, event);
	};
	fire('contextMenu', 'notes.txt', 1000, 40, 40);
	fire('mouseUp', 'Open file', 1000 + held, 46, 52);
	return {
		chosen: choose.mock.calls.length,
		open: document.querySelector('[data-slot="context-menu-content"][data-open]') !== null,
	};
}

afterEach(cleanup);

describe('ContextMenu on macOS', () => {
	it('chooses nothing when the click that opened it slips onto a row', () => {
		expect(rightClickSlippingOntoRow(120)).toEqual({ chosen: 0, open: true });
	});

	it('chooses the row a longer press is dragged to', () => {
		expect(rightClickSlippingOntoRow(600)).toEqual({ chosen: 1, open: false });
	});
});
