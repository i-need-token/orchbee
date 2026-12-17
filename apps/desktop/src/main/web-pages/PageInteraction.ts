import { setTimeout as delay } from 'node:timers/promises';

import type { WebContents } from 'electron';
import { z } from 'zod';

import { keyStroke, typedStroke, type KeyStroke } from './page-keys';
import { OperationFailure, type OperationRun } from './page-operations';
import {
	FOCUS_FUNCTION,
	POINT_FUNCTION,
	SCROLL_FUNCTION,
	SELECT_FUNCTION,
	SETTLE_EXPRESSION,
} from './page-scripts';
import type { PageDebugger } from './PageDebugger';

/** How long an operation waits before it looks again at an element that cannot take input yet. */
const RETRY_MILLISECONDS = 100;

const PointSchema = z.object({
	reason: z.enum(['covered', 'disabled', 'hidden', 'outside', 'stale']).nullable(),
	x: z.number().optional(),
	y: z.number().optional(),
});
const ReasonSchema = z.string().nullable();
const RootSchema = z.object({ result: z.object({ objectId: z.string().optional() }) });

interface Point {
	readonly x: number;
	readonly y: number;
}

/**
 * An operation's input into a page, as a person's: Electron's input events and text insertion,
 * which reach the page without moving the person's keyboard into it, and scrolling by the page's own
 * script. An element takes a pointer only once it shows, is enabled, is in the viewport after
 * scrolling, holds still and is not covered, and an operation waits for that until its deadline, as
 * Playwright does.
 */
export class PageInteraction {
	readonly #contents: WebContents;
	readonly #debug: PageDebugger;

	constructor(contents: WebContents, debug: PageDebugger) {
		this.#contents = contents;
		this.#debug = debug;
	}

	async click(run: OperationRun, node: number): Promise<void> {
		const point = await this.#point(run, node, true);
		run.reached = true;
		this.#mouse('mouseMove', point);
		this.#mouse('mouseDown', point);
		this.#mouse('mouseUp', point);
		await this.#settle(run);
	}

	async hover(run: OperationRun, node: number): Promise<void> {
		const point = await this.#point(run, node, true);
		run.reached = true;
		this.#mouse('mouseMove', point);
		await this.#settle(run);
	}

	/** Replaces what an editable element holds with `text`. */
	async fill(run: OperationRun, node: number, text: string): Promise<void> {
		await this.#prepare(run, node, FOCUS_FUNCTION, [true]);
		run.reached = true;
		if (text === '') this.#press({ keyCode: 'Delete', modifiers: [], text: null });
		else await run.within(this.#contents.insertText(text));
		await this.#settle(run);
	}

	/** Types `text` key by key, into the element `node` or wherever the page's keyboard focus is. */
	async type(run: OperationRun, node: number | undefined, text: string): Promise<void> {
		if (node !== undefined) await this.#prepare(run, node, FOCUS_FUNCTION, [false]);
		run.reached = true;
		// A character no key types arrives as text, as an input method commits it.
		let pending = '';
		for (const character of text.replaceAll('\r\n', '\n')) {
			run.check();
			const stroke = typedStroke(character);
			if (stroke === null) {
				pending += character;
				continue;
			}
			if (pending !== '') await run.within(this.#contents.insertText(pending));
			pending = '';
			this.#press(stroke);
		}
		if (pending !== '') await run.within(this.#contents.insertText(pending));
		await this.#settle(run);
	}

	async key(run: OperationRun, node: number | undefined, key: string): Promise<void> {
		const stroke = keyStroke(key);
		if (stroke === null) throw new OperationFailure('input-invalid');
		if (node !== undefined) await this.#prepare(run, node, FOCUS_FUNCTION, [false]);
		run.reached = true;
		this.#press(stroke);
		await this.#settle(run);
	}

	/** Picks the options of a `<select>` with `values`, telling the page as a person's pick does. */
	async select(run: OperationRun, node: number, values: readonly string[]): Promise<void> {
		await this.#prepare(run, node, SELECT_FUNCTION, [values]);
		run.reached = true;
		await this.#settle(run);
	}

	/**
	 * Scrolls the container of the element `node` that can still scroll that way, else the page, by
	 * most of what it shows; the page's own script scrolls it, as agent-browser's does, which reaches
	 * a page no window shows and a frame under the pointer alike.
	 */
	async scroll(
		run: OperationRun,
		node: number | undefined,
		direction: 'down' | 'left' | 'right' | 'up',
	): Promise<void> {
		let objectId: string;
		if (node === undefined) {
			const root = RootSchema.parse(
				await run.within(
					this.#debug.send('Runtime.evaluate', {
						expression: 'document.scrollingElement || document.documentElement',
						objectGroup: this.#debug.objectGroup,
					}),
				),
			).result.objectId;
			if (root === undefined) throw new OperationFailure('unavailable');
			objectId = root;
		} else {
			objectId = await this.#element(run, node);
		}
		run.reached = true;
		const reason = ReasonSchema.parse(
			await run.within(this.#debug.call(objectId, SCROLL_FUNCTION, [direction])),
		);
		if (reason === 'stale') throw new OperationFailure('element-stale');
		await this.#settle(run);
	}

	/** Where a pointer reaches the element `node`, in the page's device-independent pixels, once it can. */
	async #point(run: OperationRun, node: number, hitTest: boolean): Promise<Point> {
		for (;;) {
			const objectId = await this.#element(run, node);
			const point = PointSchema.parse(
				await run.within(this.#debug.call(objectId, POINT_FUNCTION, [hitTest])),
			);
			if (point.reason === 'stale') throw new OperationFailure('element-stale');
			if (point.reason === null && point.x !== undefined && point.y !== undefined) {
				run.blocked = null;
				// Input events count the page's zoom, which CSS pixels leave out.
				const zoom = this.#contents.getZoomFactor();
				return { x: Math.round(point.x * zoom), y: Math.round(point.y * zoom) };
			}
			// One out of view after it was scrolled to shows nowhere a pointer reaches.
			run.blocked =
				point.reason === 'covered' || point.reason === 'disabled' ? point.reason : 'hidden';
			await run.within(delay(RETRY_MILLISECONDS));
		}
	}

	/** Runs one of the scripts that ready an element for input, until it can take it. */
	async #prepare(
		run: OperationRun,
		node: number,
		script: string,
		args: readonly unknown[],
	): Promise<void> {
		for (;;) {
			const objectId = await this.#element(run, node);
			const reason = ReasonSchema.parse(await run.within(this.#debug.call(objectId, script, args)));
			if (reason === null) {
				run.blocked = null;
				return;
			}
			if (reason === 'stale') throw new OperationFailure('element-stale');
			// An element that is no control of the kind, or no option of the values, never will be.
			if (reason !== 'hidden' && reason !== 'disabled') throw new OperationFailure('input-invalid');
			run.blocked = reason;
			await run.within(delay(RETRY_MILLISECONDS));
		}
	}

	/** A handle on the element `node`, which a page that rebuilt or dropped it no longer has. */
	async #element(run: OperationRun, node: number): Promise<string> {
		const objectId = await run.within(this.#debug.element(node));
		if (objectId === null) throw new OperationFailure('element-stale');
		return objectId;
	}

	#mouse(type: 'mouseDown' | 'mouseMove' | 'mouseUp', point: Point): void {
		if (type === 'mouseMove') this.#contents.sendInputEvent({ type, ...point });
		else this.#contents.sendInputEvent({ button: 'left', clickCount: 1, type, ...point });
	}

	#press(stroke: KeyStroke): void {
		const modifiers = [...stroke.modifiers];
		this.#contents.sendInputEvent({ keyCode: stroke.keyCode, modifiers, type: 'keyDown' });
		if (stroke.text !== null) {
			this.#contents.sendInputEvent({ keyCode: stroke.text, modifiers, type: 'char' });
		}
		this.#contents.sendInputEvent({ keyCode: stroke.keyCode, modifiers, type: 'keyUp' });
	}

	/**
	 * Lets the page handle the input before the operation ends: a page that navigated away answers
	 * no more, which leaves the input done; a page that stops answering ends the run at its deadline.
	 */
	async #settle(run: OperationRun): Promise<void> {
		try {
			await run.within(this.#debug.evaluate(SETTLE_EXPRESSION, true));
		} catch {
			run.check();
		}
	}
}
