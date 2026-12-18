import type {
	MermaidDrawRequest,
	MermaidDrawResponse,
	MermaidTheme,
	MermaidWorkerMessage,
} from './mermaid-diagram-protocol';

/** A drawing as an image: an SVG document that loads nothing and runs nothing. */
export interface MermaidImage {
	/** The document's address, as an image's `src` takes it. */
	readonly url: string;
	/** In CSS pixels, as it was drawn. */
	readonly width: number;
	readonly height: number;
	/** The color it was drawn on, which a copy of it is filled with. */
	readonly background: string;
}

/** How a diagram's drawing stands: not drawn yet, drawn, or not drawn because its text is wrong. */
export type MermaidDrawing =
	| { readonly kind: 'drawing' }
	| { readonly kind: 'drawn'; readonly image: MermaidImage }
	| { readonly kind: 'failed' };

interface DrawingEntry {
	readonly source: string;
	readonly theme: MermaidTheme;
	drawing: MermaidDrawing;
	readonly listeners: Set<() => void>;
	/** Whether it waits its turn to be drawn. */
	queued: boolean;
}

/**
 * The diagram the worker draws now, and the timer that gives up on it, which starts once the worker
 * has loaded.
 */
interface DrawingInProgress {
	readonly entry: DrawingEntry;
	readonly requestId: number;
	timer: ReturnType<typeof setTimeout> | null;
}

const DRAWING: MermaidDrawing = { kind: 'drawing' };
/** A diagram that takes longer than this to draw, once the worker has loaded, counts as one that does not draw. */
const DRAW_TIMEOUT_MS = 20_000;
/** How long the worker stays once nothing is left to draw. */
const IDLE_WORKER_MS = 60_000;
/** How many drawings stay that no diagram on the page shows, for a theme or a view that returns. */
const KEPT_DRAWINGS = 64;

/** Every diagram's drawing, by its theme and text. Later uses move a drawing to the end. */
const entries = new Map<string, DrawingEntry>();
/** The diagrams waiting to be drawn, in the order they were asked for. */
const queue: DrawingEntry[] = [];
let worker: Worker | null = null;
/** Whether the worker has loaded, so that how long a diagram takes to draw is its own time. */
let workerReady = false;
let current: DrawingInProgress | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let nextRequest = 1;

function entryKey(source: string, theme: MermaidTheme): string {
	return `${theme.key}\n${source}`;
}

/** Drops the oldest drawings beyond those kept that no diagram shows or waits for. */
function forget(): void {
	let extra = entries.size - KEPT_DRAWINGS;
	for (const [key, entry] of entries) {
		if (extra <= 0) return;
		if (entry.listeners.size > 0 || entry === current?.entry) continue;
		entries.delete(key);
		extra -= 1;
	}
}

function timeDrawing(drawing: DrawingInProgress): void {
	drawing.timer ??= setTimeout(abandon, DRAW_TIMEOUT_MS);
}

function stopTiming(drawing: DrawingInProgress): void {
	if (drawing.timer !== null) clearTimeout(drawing.timer);
}

function settle(entry: DrawingEntry, drawing: MermaidDrawing): void {
	entry.drawing = drawing;
	for (const listener of entry.listeners) listener();
}

/** Ends the worker, as one that stopped answering or that nothing has been asked of for a while. */
function stopWorker(): void {
	worker?.terminate();
	worker = null;
	workerReady = false;
	if (idleTimer !== null) clearTimeout(idleTimer);
	idleTimer = null;
}

/** Gives up on the diagram being drawn, and on the worker drawing it. */
function abandon(): void {
	const abandoned = current;
	if (abandoned === null) return;
	stopTiming(abandoned);
	current = null;
	stopWorker();
	settle(abandoned.entry, { kind: 'failed' });
	drawNext();
}

function receive(response: MermaidDrawResponse): void {
	const drawn = current;
	if (drawn?.requestId !== response.requestId) return;
	stopTiming(drawn);
	current = null;
	settle(
		drawn.entry,
		response.kind === 'drawn'
			? {
					image: {
						background: drawn.entry.theme.background,
						height: response.height,
						url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(response.svg)}`,
						width: response.width,
					},
					kind: 'drawn',
				}
			: { kind: 'failed' },
	);
	forget();
	drawNext();
}

function startWorker(): Worker {
	// A same-origin worker, which the page's `script-src 'self'` admits.
	const started = new Worker(new URL('./mermaid-worker.ts', import.meta.url), {
		name: 'mermaid-diagram',
		type: 'module',
	});
	started.addEventListener('message', (event: MessageEvent<MermaidWorkerMessage>) => {
		if (started !== worker) return;
		if (event.data.kind !== 'ready') {
			receive(event.data);
			return;
		}
		workerReady = true;
		if (current !== null) timeDrawing(current);
	});
	// A worker that fails to load or to run fails the diagram it was drawing, and the next starts another.
	started.addEventListener('error', () => {
		if (started === worker) abandon();
	});
	return started;
}

/** Sends the worker the next diagram that a view still shows, one at a time. */
function drawNext(): void {
	if (current !== null) return;
	let entry = queue.shift();
	while (entry !== undefined && (entry.listeners.size === 0 || entry.drawing.kind !== 'drawing')) {
		entry.queued = false;
		entry = queue.shift();
	}
	if (entry === undefined) {
		if (worker !== null && idleTimer === null) idleTimer = setTimeout(stopWorker, IDLE_WORKER_MS);
		return;
	}
	entry.queued = false;
	if (idleTimer !== null) clearTimeout(idleTimer);
	idleTimer = null;
	worker ??= startWorker();
	const request: MermaidDrawRequest = {
		requestId: nextRequest,
		source: entry.source,
		theme: entry.theme,
	};
	nextRequest += 1;
	current = { entry, requestId: request.requestId, timer: null };
	if (workerReady) timeDrawing(current);
	worker.postMessage(request);
}

/** How the drawing of `source` in `theme` stands now; the same object until it changes. */
export function mermaidDrawing(source: string, theme: MermaidTheme): MermaidDrawing {
	return entries.get(entryKey(source, theme))?.drawing ?? DRAWING;
}

/**
 * Asks for `source` drawn in `theme`, and hears once it is drawn or fails. The worker that draws it
 * starts with the first diagram the page shows; a diagram no view shows any longer by its turn is not
 * drawn.
 */
export function subscribeMermaidDrawing(
	source: string,
	theme: MermaidTheme,
	listener: () => void,
): () => void {
	const key = entryKey(source, theme);
	const entry = entries.get(key) ?? {
		drawing: DRAWING,
		listeners: new Set(),
		queued: false,
		source,
		theme,
	};
	entries.delete(key);
	entries.set(key, entry);
	entry.listeners.add(listener);
	if (entry.drawing.kind === 'drawing' && !entry.queued && entry !== current?.entry) {
		entry.queued = true;
		queue.push(entry);
		drawNext();
	}
	return () => {
		entry.listeners.delete(listener);
		forget();
	};
}
