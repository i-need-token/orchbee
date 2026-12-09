// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../tooltip';

function shown(): string | null {
	return document.querySelector('[data-slot="tooltip-content"]')?.textContent ?? null;
}

function hover(element: HTMLElement): void {
	fireEvent.pointerEnter(element, { pointerType: 'mouse' });
	fireEvent.mouseEnter(element);
	fireEvent.mouseMove(element, { movementX: 4, movementY: 4 });
}

function renderTwoTooltips(): void {
	render(
		<TooltipProvider>
			{['First', 'Second'].map((name) => (
				<Tooltip key={name}>
					<TooltipTrigger>{name}</TooltipTrigger>
					<TooltipContent>{`${name} tip`}</TooltipContent>
				</Tooltip>
			))}
		</TooltipProvider>,
	);
}

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe('TooltipProvider', () => {
	it('makes each hovered trigger wait the whole delay, even beside an open tooltip', () => {
		vi.useFakeTimers();
		renderTwoTooltips();
		const [first, second] = [screen.getByText('First'), screen.getByText('Second')];

		hover(first);
		act(() => vi.advanceTimersByTime(699));
		expect(shown()).toBeNull();
		act(() => vi.advanceTimersByTime(1));
		expect(shown()).toBe('First tip');

		fireEvent.mouseLeave(first, { relatedTarget: second });
		hover(second);
		act(() => vi.advanceTimersByTime(699));
		expect(shown()).not.toBe('Second tip');
		act(() => vi.advanceTimersByTime(1));
		expect(shown()).toBe('Second tip');
	});

	it('shows a tooltip on keyboard focus without the hover delay', () => {
		vi.useFakeTimers();
		renderTwoTooltips();

		fireEvent.focus(screen.getByText('Second'));
		expect(shown()).toBe('Second tip');
	});
});
