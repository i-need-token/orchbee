// @vitest-environment jsdom

import type { DesktopWindowResizeLoop } from '@orchbee/desktop-client-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { countResizeLoops } from '../countResizeLoops';

/** What the observers given an element since the last frame report, which each does at least once. */
let reports: (() => void)[] = [];

class FrameResizeObserver {
	readonly #callback: ResizeObserverCallback;

	constructor(callback: ResizeObserverCallback) {
		this.#callback = callback;
	}

	disconnect(): void {}

	observe(target: Element): void {
		const entry: ResizeObserverEntry = {
			borderBoxSize: [],
			contentBoxSize: [],
			contentRect: target.getBoundingClientRect(),
			devicePixelContentBoxSize: [],
			target,
		};
		reports.push(() => this.#callback([entry], this));
	}

	unobserve(): void {}
}

/** Lets one frame pass: its callbacks run first, then the observers report. */
function passFrame(): void {
	vi.advanceTimersToNextFrame();
	for (const report of reports.splice(0)) report();
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('ResizeObserver', FrameResizeObserver);
	reports = [];
});

afterEach(() => {
	document.body.replaceChildren();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('countResizeLoops', () => {
	it.each([1, 2, 3])(
		'tells a loop that swings over %i frames as one run, with its part',
		(over) => {
			document.body.innerHTML =
				'<section data-slot="workbench-sidebar"></section>' +
				'<section data-slot="workbench-terminal-viewport"><div data-slot="unnamed"></div></section>';
			const waiting = document.querySelector('[data-slot="unnamed"]');
			if (waiting === null) throw new Error('The waiting element is missing.');
			const loops: DesktopWindowResizeLoop[] = [];
			const takeNotice = countResizeLoops(window, (loop) => loops.push(loop));

			for (let count = 0; count < 200; count += 1) {
				for (let frame = 0; frame < over; frame += 1) passFrame();
				new ResizeObserver(() => undefined).observe(waiting);
				takeNotice();
			}
			for (let count = 0; count < 20; count += 1) passFrame();

			expect(loops).toEqual([
				{ frames: 200, milliseconds: expect.any(Number), part: 'workbench-terminal-viewport' },
			]);
		},
	);

	it('tells nothing of notices that settle, however many there are', () => {
		const tell = vi.fn<(loop: DesktopWindowResizeLoop) => void>();
		const takeNotice = countResizeLoops(window, tell);

		for (let count = 0; count < 200; count += 1) {
			for (let frame = 0; frame < 3; frame += 1) {
				passFrame();
				takeNotice();
			}
			for (let frame = 0; frame < 20; frame += 1) passFrame();
		}

		expect(tell).not.toHaveBeenCalled();
	});

	it('takes no size the person drags for a loop, and tells of one that ran before', () => {
		const loops: DesktopWindowResizeLoop[] = [];
		const takeNotice = countResizeLoops(window, (loop) => loops.push(loop));
		const drags = [
			() => window.dispatchEvent(new Event('resize')),
			() => window.dispatchEvent(new MouseEvent('pointermove', { buttons: 1 })),
		];

		for (const drag of drags) {
			for (let count = 0; count < 500; count += 1) {
				drag();
				passFrame();
				takeNotice();
			}
		}
		expect(loops).toEqual([]);

		for (let count = 0; count < 100; count += 1) {
			passFrame();
			takeNotice();
		}
		window.dispatchEvent(new Event('resize'));
		expect(loops).toHaveLength(1);
	});

	it('tells of a loop that goes on while it still lasts, and seldom', () => {
		const loops: DesktopWindowResizeLoop[] = [];
		const takeNotice = countResizeLoops(window, (loop) => loops.push(loop));

		const frames = 40_000;
		for (let count = 0; count < frames; count += 1) {
			passFrame();
			takeNotice();
		}

		expect(loops.length).toBeGreaterThan(0);
		expect(loops.length).toBeLessThan(frames / 1000);
	});
});
