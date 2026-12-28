import { drawTerminalPicture } from '@orchbee/terminal';

import { SheetFall } from './sheet/SheetFall';
import { SheetPainter } from './sheet/SheetPainter';
import type { SheetColor } from './sheet/sheet-types';
import { copyOfView } from './utils/copyOfView';
import { groundOf } from './utils/groundOf';

/** The most of a frame's time a change takes in: a busy moment slows it rather than cutting it. */
const FRAME_MS = 34;
/** How much faster than it fell the sheet is hung again. */
const HANGING_SPEED = 1.15;
/** How long the sheet takes to turn around when the person switches back while it moves. */
const TURNING_MS = 70;
/** How far into its fall a sheet waits, in seconds, while the terminal behind it shows nothing. */
const HELD_S = 0.07;
/** The longest a sheet waits, for that terminal or for the view whose page is to show on it. */
const WAIT_MS = 600;
/** In how many frames the browser has to have painted that page, which it does in the first. */
const PAINT_FRAMES = 4;
/** How long a conversation that comes is given to show its first text. */
const EMPTY_MS = 120;
/** The longest a change stays over the Panel, as in a window that has gone out of sight. */
const LIMIT_MS = 3000;

type AgentView = 'conversation' | 'terminal';

/** The last sheet that fell in a Panel, for the next one of its size. */
export interface KeptFall {
	readonly fall: SheetFall;
	readonly height: number;
	readonly origin: number;
	readonly width: number;
}

/** A change to start: over which Panel, to which view, and from where. */
interface ViewChangeStart {
	/** The control that was pressed, beside which the sheet comes loose; null where none shows. */
	readonly control: Element | null;
	readonly kept: KeptFall | null;
	/** Lies over the Panel's view, right after it. */
	readonly layer: HTMLElement;
	readonly to: AgentView;
}

/** The Panel's view as it is now. */
function viewOf(layer: HTMLElement): HTMLElement | null {
	const view = layer.previousElementSibling;
	return view instanceof HTMLElement ? view : null;
}

/** How fast the fall runs on the way to a view, once the sheet moves. */
function speedTo(view: AgentView): number {
	return view === 'terminal' ? 1 : -HANGING_SPEED;
}

/** Whether a terminal in `view` shows something, which its canvases then hold until the task ends. */
function drawTerminals(view: HTMLElement): boolean {
	let shows = false;
	for (const canvas of view.querySelectorAll('canvas')) {
		if (!canvas.checkVisibility({ visibilityProperty: true })) continue;
		if (drawTerminalPicture(canvas)) shows = true;
	}
	return shows;
}

/**
 * One change of a Panel between its Agent's terminal and its conversation. The conversation hangs
 * before the terminal like a sheet of cloth: it comes loose beside the control that was pressed and
 * falls, and it is hung again the same way back; it turns around where it is when the person switches
 * back meanwhile. The Panel shows the other view at once, which takes the keys and the pointer from
 * then on, and the sheet moves over it.
 */
export class ViewChange {
	/** What fell or was hung, for the next change of this Panel. */
	readonly kept: KeptFall;
	/** How far into its fall the sheet is, in seconds, once its page is on it. */
	#at = 0;
	/** Whether the Panel shows its terminal behind the sheet, or was given long enough to. */
	#behind = false;
	/** The conversation as it showed, until the sheet lies over it. */
	#cover: HTMLElement | null = null;
	#ended = false;
	#frame = 0;
	#last: number | null = null;
	readonly #layer: HTMLElement;
	/** The view that leaves, which the Panel may still show as the change begins. */
	#leaving: HTMLElement;
	#limit: ReturnType<typeof setTimeout> | undefined;
	/** The page that is to be on the sheet, until it is. */
	#page: HTMLElement | null = null;
	readonly #painter: SheetPainter;
	readonly #points: Float32Array;
	readonly #sizes: ResizeObserver;
	/** How fast the fall runs: backwards as the sheet is hung. */
	#speed: number;
	#started: number | null = null;
	#taken = false;
	#to: AgentView;
	/** For how many frames the page has stood in the canvas without being painted. */
	#unpainted = 0;
	/** The terminal as it showed, for as long as the Panel shows none behind the sheet. */
	#wall: HTMLElement | null = null;

	private constructor(
		{ layer, to }: ViewChangeStart,
		leaving: HTMLElement,
		place: DOMRectReadOnly,
		painter: SheetPainter,
		kept: KeptFall,
	) {
		this.kept = kept;
		this.#layer = layer;
		this.#leaving = leaving;
		this.#painter = painter;
		this.#points = new Float32Array(kept.fall.columns * kept.fall.rows * 3);
		this.#speed = speedTo(to);
		this.#to = to;
		this.#limitTime();
		this.#sizes = new ResizeObserver(() => {
			const { height, width } = layer.getBoundingClientRect();
			if (height !== place.height || width !== place.width) this.end();
		});
	}

	/**
	 * Starts a change just before the Panel shows the other view. Null where the Panel changes plainly:
	 * the person wants less motion, the Panel is out of sight or drawn smaller than it is, or the
	 * browser cannot put a page on a sheet.
	 */
	static start(start: ViewChangeStart): ViewChange | null {
		const { control, kept, layer } = start;
		const view = viewOf(layer);
		const place = layer.getBoundingClientRect();
		if (
			view === null ||
			layer.offsetWidth === 0 ||
			Math.abs(layer.offsetWidth - place.width) > 1 ||
			layer.ownerDocument.visibilityState !== 'visible' ||
			!layer.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
			matchMedia('(prefers-reduced-motion: reduce)').matches
		) {
			return null;
		}
		const painter = SheetPainter.begin(layer.ownerDocument, devicePixelRatio);
		if (painter === null) return null;
		const { height, width } = place;
		const pressed = control?.getBoundingClientRect();
		const middle =
			pressed === undefined || pressed.width === 0
				? width
				: pressed.left + pressed.width / 2 - place.left;
		const origin = Math.round(Math.min(width, Math.max(0, middle)));
		const same = kept?.height === height && kept.origin === origin && kept.width === width;
		const change = new ViewChange(
			start,
			view,
			place,
			painter,
			same ? kept : { fall: new SheetFall(width, height, origin), height, origin, width },
		);
		let started = false;
		try {
			started = change.#leave(view, place);
		} finally {
			if (!started) change.end();
		}
		return started ? change : null;
	}

	/** Ends the change where it is; the Panel's view shows as it is. */
	end(): void {
		if (this.#ended) return;
		this.#ended = true;
		cancelAnimationFrame(this.#frame);
		clearTimeout(this.#limit);
		this.#sizes.disconnect();
		this.#cover?.remove();
		this.#wall?.remove();
		this.#painter.dispose();
	}

	/**
	 * Turns the moving sheet around just before the Panel shows the view it came from; false when the
	 * change is over or has not begun to move, so that another one is to start.
	 */
	turn(to: AgentView): boolean {
		const view = this.#coming();
		if (this.#ended || !this.#taken || to === this.#to || view === null) return false;
		if (to === 'conversation' && this.#wall === null) {
			if (!this.#putWall(view)) return false;
			this.#layer.append(this.#painter.canvas);
		}
		this.#behind = false;
		this.#leaving = view;
		this.#started = null;
		this.#to = to;
		this.#limitTime();
		return true;
	}

	#limitTime(): void {
		clearTimeout(this.#limit);
		this.#limit = setTimeout(() => this.end(), LIMIT_MS);
	}

	/** Puts what shows now over the Panel, before its view goes; false with nothing to show. */
	#leave(view: HTMLElement, place: DOMRectReadOnly): boolean {
		const { canvas } = this.#painter;
		canvas.addEventListener('webglcontextlost', () => this.end());
		canvas.addEventListener('paint', this.#takePage);
		if (this.#to === 'conversation') {
			if (!this.#putWall(view)) return false;
		} else {
			const ground = groundOf(view);
			this.#cover = copyOfView(view, this.#layer, ground);
			if (this.#cover === null || !this.#dress(view, ground, place)) return false;
		}
		this.#sizes.observe(this.#layer);
		this.#frame = requestAnimationFrame(this.#step);
		return true;
	}

	/** Puts a still of the terminal in `view` over the Panel; false while it shows nothing. */
	#putWall(view: HTMLElement): boolean {
		this.#wall = drawTerminals(view) ? copyOfView(view, this.#layer, groundOf(view)) : null;
		return this.#wall !== null;
	}

	/** Has the browser paint a copy of the conversation in `view` for the sheet; false if it cannot. */
	#dress(view: HTMLElement, ground: SheetColor, place: DOMRectReadOnly): boolean {
		const pixels = (from: number, until: number): number =>
			Math.round(until * devicePixelRatio) - Math.round(from * devicePixelRatio);
		const ready = this.#painter.setScene({
			deviceHeight: pixels(place.top, place.bottom),
			deviceWidth: pixels(place.left, place.right),
			ground,
			pixelRatio: devicePixelRatio,
		});
		if (!ready) return false;
		this.#layer.append(this.#painter.canvas);
		this.#page = copyOfView(view, this.#painter.canvas, ground);
		// Chrome paints from version 157 on only what asks for it itself.
		this.#page?.setAttribute('drawable', '');
		return this.#page !== null;
	}

	/** Takes the page the browser has just painted onto the sheet, once. */
	readonly #takePage = (): void => {
		if (this.#page === null || this.#ended) return;
		this.#painter.takePicture(this.#page);
		this.#page.remove();
		this.#page = null;
		this.#taken = true;
		if (this.#to === 'conversation') this.#at = this.kept.fall.duration;
		this.#show();
	};

	readonly #step = (time: number): void => {
		let goesOn = false;
		try {
			goesOn = this.#goOn(time);
		} finally {
			if (goesOn) this.#frame = requestAnimationFrame(this.#step);
			else this.end();
		}
	};

	/** The view that comes, once the Panel shows it. */
	#coming(): HTMLElement | null {
		const view = viewOf(this.#layer);
		return view === this.#leaving ? null : view;
	}

	/** Moves the sheet to where it is in the frame at `time`; false once it has fallen or hangs. */
	#goOn(time: number): boolean {
		this.#started ??= time;
		const passed = this.#last === null ? 0 : Math.min(FRAME_MS, time - this.#last);
		this.#last = time;
		const waited = time - this.#started;
		const view = this.#coming();
		if (!this.#taken) {
			if (this.#page !== null) {
				this.#unpainted += 1;
				return this.#unpainted <= PAINT_FRAMES;
			}
			if (view !== null && this.#to === 'conversation') {
				const ready = waited > EMPTY_MS || view.innerText.trim() !== '';
				const place = this.#layer.getBoundingClientRect();
				if (ready && !this.#dress(view, groundOf(view), place)) return false;
			}
			return waited < WAIT_MS;
		}
		// The sheet lies where the copy beneath it showed the same until this frame.
		this.#cover?.remove();
		this.#cover = null;
		if (this.#to === 'terminal' && !this.#behind && (this.#wall !== null || this.#at >= HELD_S)) {
			this.#behind = (view !== null && drawTerminals(view)) || waited > WAIT_MS;
			if (this.#behind) {
				this.#wall?.remove();
				this.#wall = null;
			} else if (this.#wall === null) {
				return true;
			}
		}
		const speed = speedTo(this.#to);
		this.#speed = speed + (this.#speed - speed) * Math.exp(-passed / TURNING_MS);
		this.#at += (this.#speed * passed) / 1000;
		return this.#show();
	}

	/** Draws the sheet as it is now; false once it has fallen or hangs. */
	#show(): boolean {
		const { fall } = this.kept;
		const falls = fall.readAt(this.#at, this.#points);
		if (this.#to === 'terminal' ? !falls : this.#at <= 0 && this.#speed < 0) return false;
		this.#painter.draw(this.#points, fall.columns, fall.rows);
		return true;
	}
}
