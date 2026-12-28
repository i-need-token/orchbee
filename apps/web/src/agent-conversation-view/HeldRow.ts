import type { ConversationViewport } from './ConversationViewport';

/**
 * Calls `then` once the press under way is over, and the click that comes of it: with true, or with
 * false where the finger went on to scroll.
 */
function oncePressed(then: (released: boolean) => void): void {
	const over = new AbortController();
	const end = ({ type }: PointerEvent): void => {
		over.abort();
		setTimeout(() => then(type === 'pointerup'));
	};
	window.addEventListener('pointerup', end, { capture: true, signal: over.signal });
	window.addEventListener('pointercancel', end, { capture: true, signal: over.signal });
}

/**
 * The row a view keeps in place while a bar stands at it, so that what the Agent goes on to write
 * moves nothing from under it, where the list follows its end. It is let go as the last of the view's
 * bars has gone.
 */
export class HeldRow {
	readonly #viewport: ConversationViewport;
	/** How many bars stand. */
	#bars = 0;
	#row: string | null = null;

	constructor(viewport: ConversationViewport) {
		this.#viewport = viewport;
	}

	/**
	 * Keeps the row that `place` is in for a bar that stands at it, until the function it returns is
	 * told what ended the bar: a press, or null for anything else.
	 */
	keepAt(place: Element): (press: PointerEvent | null) => void {
		this.#bars += 1;
		const row = place.closest<HTMLElement>('[data-row-key]')?.dataset['rowKey'];
		if (row !== undefined && this.#viewport.followsEnd) {
			this.#row = row;
			this.#viewport.pin(row);
		}
		return (press) => {
			this.#bars -= 1;
			// The list goes on once what ended the bar is over: rows would move from under a press, and it
			// would take the person's own scrolling for its own.
			if (press === null) setTimeout(() => this.#letGo(true));
			else oncePressed((released) => this.#letGo(released));
		};
	}

	#letGo(follows: boolean): void {
		const row = this.#row;
		// What the press or the key did since may be a bar at another place, or a card about a row.
		if (row === null || this.#bars > 0) return;
		this.#row = null;
		if (this.#viewport.pinned === row) this.#viewport.unpin(follows);
	}
}
