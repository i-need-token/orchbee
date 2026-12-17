import type { InputEvent, WebContents } from 'electron';

import type { PageDebugger } from './PageDebugger';

/** How long after the person's last input, or a navigation, the page is read again. */
const SETTLE_MILLISECONDS = 250;

/**
 * The person's inputs after which the page is read again: those that give it the person's
 * activation or change what it holds, never a pointer's moves or a wheel's turns.
 */
const READ_AFTER = new Set<InputEvent['type']>([
	'char',
	'gestureTap',
	'keyDown',
	'keyUp',
	'mouseDown',
	'mouseUp',
	'rawKeyDown',
	'touchEnd',
]);

/**
 * Whether the page's document holds a leave check that Chromium runs: a `beforeunload` listener or
 * handler, in a document the person used, as Chromium asks before leaving only one they did.
 */
const ASKS_EXPRESSION = `(() => {
	const listeners = getEventListeners(window).beforeunload;
	const checks = window.onbeforeunload !== null || (listeners !== undefined && listeners.length > 0);
	return checks && navigator.userActivation.hasBeenActive;
})()`;

/**
 * Foresees whether a page asks before it is left, which otherwise shows only once a leave was
 * refused. It reads the page after the person's input and as it navigates, never on a timer; a
 * read the page leaves unanswered keeps what was foreseen.
 */
export class PageLeaveForecast {
	readonly #contents: WebContents;
	readonly #debugger: PageDebugger;
	readonly #changed: () => void;
	#asks = false;
	#timer: NodeJS.Timeout | undefined;
	/** The reads started, of which only the latest counts. */
	#reads = 0;
	#ended = false;
	readonly #input = (_event: unknown, input: InputEvent): void => {
		if (READ_AFTER.has(input.type)) this.#settle();
	};
	/** A new document holds no leave check yet, nor the person's activation. */
	readonly #document = (): void => {
		this.#reads += 1;
		this.#set(false);
	};
	readonly #inPage = (_event: unknown, _url: string, isMainFrame: boolean): void => {
		if (isMainFrame) this.#settle();
	};
	readonly #loaded = (): void => this.#settle();
	readonly #gone = (): void => this.#document();

	constructor(contents: WebContents, debug: PageDebugger, changed: () => void) {
		this.#contents = contents;
		this.#debugger = debug;
		this.#changed = changed;
		contents.on('input-event', this.#input);
		contents.on('did-navigate', this.#document);
		contents.on('did-navigate-in-page', this.#inPage);
		contents.on('did-stop-loading', this.#loaded);
		contents.on('render-process-gone', this.#gone);
	}

	/** Whether the page's leave check would ask the person now. */
	get asks(): boolean {
		return this.#asks;
	}

	/** Stops foreseeing; what was foreseen stays as it was. */
	end(): void {
		if (this.#ended) return;
		this.#ended = true;
		clearTimeout(this.#timer);
		this.#reads += 1;
		const contents = this.#contents;
		if (contents.isDestroyed()) return;
		contents.off('input-event', this.#input);
		contents.off('did-navigate', this.#document);
		contents.off('did-navigate-in-page', this.#inPage);
		contents.off('did-stop-loading', this.#loaded);
		contents.off('render-process-gone', this.#gone);
	}

	/** Reads the page once the person's input or its navigation settled, which its handling needs. */
	#settle(): void {
		if (this.#ended) return;
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => this.#read(), SETTLE_MILLISECONDS);
	}

	#read(): void {
		this.#timer = undefined;
		if (this.#ended || this.#contents.isDestroyed()) return;
		this.#reads += 1;
		const read = this.#reads;
		this.#debugger.evaluateAsConsole(ASKS_EXPRESSION).then(
			(asks) => {
				if (read === this.#reads) this.#set(asks === true);
			},
			() => undefined,
		);
	}

	#set(asks: boolean): void {
		if (asks === this.#asks) return;
		this.#asks = asks;
		this.#changed();
	}
}
