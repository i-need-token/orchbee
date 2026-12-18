import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as MermaidDrawings from '../mermaid-drawings';
import type {
	MermaidDrawRequest,
	MermaidTheme,
	MermaidWorkerMessage,
} from '../mermaid-diagram-protocol';

/** A worker the test answers for, as the drawing worker would. */
class FakeWorker {
	static started: FakeWorker[] = [];
	readonly requests: MermaidDrawRequest[] = [];
	terminated = false;
	readonly #listeners = new Map<string, ((event: { readonly data?: unknown }) => void)[]>();

	constructor() {
		FakeWorker.started.push(this);
	}

	addEventListener(type: string, listener: (event: { readonly data?: unknown }) => void): void {
		this.#listeners.set(type, [...(this.#listeners.get(type) ?? []), listener]);
	}

	postMessage(request: MermaidDrawRequest): void {
		this.requests.push(request);
	}

	terminate(): void {
		this.terminated = true;
	}

	say(message: MermaidWorkerMessage): void {
		for (const listener of this.#listeners.get('message') ?? []) listener({ data: message });
	}
}

const THEME: MermaidTheme = {
	background: '#ffffff',
	border: '#999999',
	borderSubtle: '#cccccc',
	dark: false,
	fill: '#eeeeee',
	fillSecondary: '#dddddd',
	fillTertiary: '#f5f5f5',
	fontFamily: 'sans-serif',
	fontSize: 14,
	key: 'light',
	lanes: ['#ffb000'],
	line: '#666666',
	series: ['#ff0000'],
	seriesFills: ['#ffcccc'],
	text: '#111111',
};

/** A fresh copy of the module, without the drawings and the worker of another test. */
async function drawings(): Promise<typeof MermaidDrawings> {
	vi.resetModules();
	return import('../mermaid-drawings');
}

function onlyWorker(index = 0): FakeWorker {
	const worker = FakeWorker.started[index];
	if (worker === undefined) throw new Error('No worker started.');
	return worker;
}

beforeEach(() => {
	vi.useFakeTimers();
	FakeWorker.started = [];
	vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('mermaid drawings', () => {
	it('draws one diagram at a time, in order, and only those still shown', async () => {
		const { mermaidDrawing, subscribeMermaidDrawing } = await drawings();
		subscribeMermaidDrawing('graph A', THEME, () => undefined);
		const leave = subscribeMermaidDrawing('graph B', THEME, () => undefined);
		subscribeMermaidDrawing('graph C', THEME, () => undefined);
		leave();
		const worker = onlyWorker();
		worker.say({ kind: 'ready' });
		expect(worker.requests.map(({ source }) => source)).toEqual(['graph A']);

		worker.say({ height: 1, kind: 'drawn', requestId: 1, svg: '<svg></svg>', width: 2 });
		expect(mermaidDrawing('graph A', THEME).kind).toBe('drawn');
		expect(worker.requests.map(({ source }) => source)).toEqual(['graph A', 'graph C']);
		worker.say({ kind: 'failed', requestId: 2 });
		expect(mermaidDrawing('graph C', THEME).kind).toBe('failed');
		expect(mermaidDrawing('graph B', THEME).kind).toBe('drawing');
	});

	it('gives up on a diagram the loaded worker does not answer, and draws the next with another', async () => {
		const { mermaidDrawing, subscribeMermaidDrawing } = await drawings();
		const heard = vi.fn<() => void>();
		subscribeMermaidDrawing('graph slow', THEME, heard);
		subscribeMermaidDrawing('graph next', THEME, () => undefined);
		// Loading the worker takes no part of a diagram's time.
		await vi.advanceTimersByTimeAsync(60_000);
		expect(mermaidDrawing('graph slow', THEME).kind).toBe('drawing');
		const first = onlyWorker();
		first.say({ kind: 'ready' });
		await vi.advanceTimersByTimeAsync(20_000);

		expect(mermaidDrawing('graph slow', THEME).kind).toBe('failed');
		expect(heard).toHaveBeenCalledOnce();
		expect(first.terminated).toBe(true);
		const second = onlyWorker(1);
		expect(second.requests.map(({ source }) => source)).toEqual(['graph next']);
		// A late answer from the worker given up on changes nothing.
		first.say({ height: 1, kind: 'drawn', requestId: 1, svg: '<svg></svg>', width: 2 });
		expect(mermaidDrawing('graph slow', THEME).kind).toBe('failed');
	});
});
