import { drawTerminalPicture, type TerminalPicture } from '@orchbee/terminal';

import { DustPainter } from './dust/DustPainter';
import { dustTimes } from './dust/dustTimes';
import type { DustBox, DustColor, DustScene } from './dust/dust-types';
import { isDark } from './dust/isDark';
import { copyOfView } from './utils/copyOfView';
import { evenLines } from './utils/evenLines';
import { linesInSight } from './utils/linesInSight';
import { groundOf, shownShares } from './utils/shown-shares';

/** The most of a frame's time a change takes in: a busy moment slows it rather than cutting it. */
const FRAME_MS = 34;
/** How far a change is as its first frame shows, so that a press is answered at once. */
const FIRST_MS = 12;
/** How far it goes before the terminal's picture is there, and the longest it waits for that. */
const HELD_MS = 40;
const PICTURE_WAIT_MS = 600;
/** Until when the pieces can still turn to the lines of a conversation that has just come. */
const LINES_BY_MS = 80;
/** How long after the front has passed everything the last of a conversation that leaves is covered. */
const COVERED_AFTER_MS = 70;
/** How strongly a conversation that comes shows in the theme color, and how long that takes to fade. */
const TINT = 0.9;
const TINT_FADE_MS = 340;
/** The longest a change stays over the Panel, as in a window that has gone out of sight. */
const LIMIT_MS = 3000;

/** Where a change is drawn: `layer` over the Panel's view, which stands right before `tint`. */
interface ViewChangePlaces {
	readonly layer: HTMLElement;
	/** Colors the conversation's text as it comes. */
	readonly tint: HTMLElement;
}

/** The Panel's view as it is now. */
function viewOf({ tint }: ViewChangePlaces): HTMLElement | null {
	const view = tint.previousElementSibling;
	return view instanceof HTMLElement ? view : null;
}

/**
 * One change of a Panel between its Agent's terminal and its conversation. The Panel shows the other
 * view at once, which takes the keys and the pointer from then on, and the change plays over it: a
 * front runs out from the control that was pressed, and behind it the letters of the one view break
 * into dust that settles as the text of the other.
 */
export class ViewChange {
	/** What the conversation that leaves showed, until dust has taken all of it. */
	#copy: HTMLElement | null = null;
	#ended = false;
	#frame = 0;
	/** The conversation that comes, once the Panel shows it. */
	#coming: HTMLElement | null = null;
	#last: number | null = null;
	readonly #limit: ReturnType<typeof setTimeout>;
	#lined = false;
	#now = 0;
	readonly #painter: DustPainter;
	/** The ground of the view that leaves. */
	#left: DustColor = [0, 0, 0];
	/** The terminal's picture that the letters come from. */
	#picture: TerminalPicture | null = null;
	readonly #place: DOMRectReadOnly;
	readonly #places: ViewChangePlaces;
	readonly #sizes: ResizeObserver;
	#started: number | null = null;
	readonly #times: ReturnType<typeof dustTimes>;
	readonly #to: DustScene['to'];

	private constructor(
		places: ViewChangePlaces,
		place: DOMRectReadOnly,
		painter: DustPainter,
		scene: DustScene,
	) {
		this.#painter = painter;
		this.#place = place;
		this.#places = places;
		this.#times = dustTimes(place.width, place.height, scene.origin);
		this.#to = scene.to;
		this.#limit = setTimeout(() => this.end(), LIMIT_MS);
		this.#sizes = new ResizeObserver(() => {
			const { height, width } = places.layer.getBoundingClientRect();
			if (height !== place.height || width !== place.width) this.end();
		});
	}

	/**
	 * Starts the change to a view just before the Panel shows it, from where `control` stands. Null
	 * where the Panel changes plainly: the person wants no motion, the Panel is out of sight or drawn
	 * smaller than it is, or there is nothing to draw with.
	 */
	static start(
		places: ViewChangePlaces,
		to: DustScene['to'],
		control: Element | null,
	): ViewChange | null {
		const { layer } = places;
		const document = layer.ownerDocument;
		const view = viewOf(places);
		const place = layer.getBoundingClientRect();
		if (
			view === null ||
			layer.offsetWidth === 0 ||
			Math.abs(layer.offsetWidth - place.width) > 1 ||
			document.visibilityState !== 'visible' ||
			!layer.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
			matchMedia('(prefers-reduced-motion: reduce)').matches
		) {
			return null;
		}
		const pixelRatio = devicePixelRatio;
		const pixels = (from: number, until: number): number =>
			Math.round(until * pixelRatio) - Math.round(from * pixelRatio);
		const from = control?.getBoundingClientRect();
		const scene: DustScene = {
			accent: shownShares(document, [getComputedStyle(layer).color]),
			deviceHeight: pixels(place.top, place.bottom),
			deviceWidth: pixels(place.left, place.right),
			origin:
				from === undefined || from.width === 0
					? { left: place.width, top: 0 }
					: {
							left: from.left + from.width / 2 - place.left,
							top: from.top + from.height / 2 - place.top,
						},
			pixelRatio,
			to,
		};
		const painter = DustPainter.begin(document);
		if (painter === null) return null;
		const change = new ViewChange(places, place, painter, scene);
		let started = false;
		try {
			started = painter.setScene(scene) && change.#leave(view);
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
		this.#copy?.remove();
		this.#painter.dispose();
		this.#places.tint.hidden = true;
	}

	/** Puts what shows now over the Panel, before its view goes; false with nothing to show. */
	#leave(view: HTMLElement): boolean {
		const { layer, tint } = this.#places;
		const { height, width } = this.#place;
		if (this.#to === 'conversation') {
			const terminal = this.#takePicture(view);
			if (terminal === null) return false;
			this.#left = groundOf(terminal);
			this.#painter.setLines(evenLines(width, height));
			tint.style.opacity = String(TINT);
			tint.hidden = false;
		} else {
			const lines = linesInSight(view, this.#place);
			this.#painter.setLines(lines.length === 0 ? evenLines(width, height) : lines);
			this.#copy = copyOfView(view, layer);
			if (this.#copy === null) return false;
			this.#left = groundOf(view);
		}
		this.#painter.setGrounds(this.#left, this.#left);
		this.#painter.canvas.addEventListener('webglcontextlost', () => this.end());
		this.#painter.draw(0);
		layer.append(this.#painter.canvas);
		this.#sizes.observe(layer);
		this.#frame = requestAnimationFrame(this.#step);
		return true;
	}

	readonly #step = (time: number): void => {
		let goesOn = false;
		try {
			goesOn = this.#draw(time);
		} finally {
			if (goesOn) this.#frame = requestAnimationFrame(this.#step);
			else this.end();
		}
	};

	/** Draws the change as it stands in the frame at `time`; false once it is over. */
	#draw(time: number): boolean {
		this.#started ??= time;
		const passed = this.#last === null ? FIRST_MS : Math.min(FRAME_MS, time - this.#last);
		this.#last = time;
		const view = viewOf(this.#places);
		if (this.#to === 'conversation') {
			this.#now += passed;
			if (view !== null) this.#meet(view);
			const fading = (this.#now - this.#times.sweep) / TINT_FADE_MS;
			this.#places.tint.style.opacity = String(TINT * Math.min(1, Math.max(0, 1 - fading)));
		} else {
			// The front sets out at once and waits, a short way on, for the letters it is to bring home,
			// which stay those the terminal shows while its Agent goes on writing.
			if (view !== null && this.#picture?.isCurrent() !== true) this.#fetch(view);
			if (this.#picture === null && time - this.#started > PICTURE_WAIT_MS) return false;
			this.#now += passed;
			if (this.#picture === null) this.#now = Math.min(this.#now, HELD_MS);
			if (this.#now > this.#times.sweep + COVERED_AFTER_MS) this.#copy?.remove();
		}
		if (this.#now >= this.#times.whole) return false;
		this.#painter.draw(this.#now);
		return true;
	}

	/** Takes in the conversation that comes, and the lines of its text as soon as it shows some. */
	#meet(view: HTMLElement): void {
		if (this.#coming === null) {
			this.#coming = view;
			const sheet = groundOf(view);
			this.#painter.setGrounds(this.#left, sheet);
			this.#places.tint.toggleAttribute('data-dark', isDark(sheet));
		}
		if (this.#lined || this.#now > LINES_BY_MS) return;
		const lines = linesInSight(view, this.#place);
		if (lines.length === 0) return;
		this.#lined = true;
		this.#painter.setLines(lines);
	}

	/** Fetches the letters of the terminal that comes, once it shows some. */
	#fetch(view: HTMLElement): void {
		const terminal = this.#takePicture(view);
		if (terminal !== null) this.#painter.setGrounds(groundOf(terminal), this.#left);
	}

	/** Takes the picture of the terminal in `view`, which it answers; null while none shows. */
	#takePicture(view: HTMLElement): HTMLCanvasElement | null {
		for (const canvas of view.querySelectorAll('canvas')) {
			if (!canvas.checkVisibility({ visibilityProperty: true })) continue;
			const picture = drawTerminalPicture(canvas);
			if (picture === null) continue;
			this.#picture = picture;
			this.#painter.setPicture(canvas, this.#frameOf(canvas), {
				height: picture.cellHeight,
				width: picture.cellWidth,
			});
			return canvas;
		}
		return null;
	}

	/** Where a terminal's canvas stands in the drawing, to the device pixel. */
	#frameOf(canvas: HTMLCanvasElement): DustBox {
		const pixelRatio = devicePixelRatio;
		const { left, top } = canvas.getBoundingClientRect();
		const along = (at: number, start: number): number =>
			(Math.round(at * pixelRatio) - Math.round(start * pixelRatio)) / pixelRatio;
		return {
			height: canvas.height / pixelRatio,
			left: along(left, this.#place.left),
			top: along(top, this.#place.top),
			width: canvas.width / pixelRatio,
		};
	}
}
