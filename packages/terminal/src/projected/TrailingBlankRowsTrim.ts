/** How long a terminal must draw nothing before the rows left blank at its end are trimmed, in ms. */
const QUIET_MILLISECONDS = 1_000;

/** How long rows must stand blank at the end of a terminal that keeps drawing, in ms. */
const STANDING_MILLISECONDS = 5_000;

/** The live frame's facts that say whether it continues the frame before it. */
interface FollowedFrame {
	readonly columns: number;
	readonly rows: number;
	readonly scrollbackRows: bigint;
}

type Timer = ReturnType<typeof setTimeout>;

/**
 * How many of an Agent's trailing blank rows are trimmed now.
 *
 * An Agent erases and draws the area around its input again and again, and that area grows and
 * shrinks. To trim what each frame leaves blank would move the text above it down and up as often. So
 * the text moves down only once the terminal has drawn nothing for a moment, or once rows have long
 * stood blank while a spinner turns. It moves up at once, as output at the end of any terminal moves
 * it, and a row pushed into history ends the trim, since the rows above the screen are others then.
 */
export class TrailingBlankRowsTrim {
	#blankRows = 0;
	#frame: FollowedFrame | undefined;
	readonly #grown: () => void;
	#quiet: Timer | undefined;
	#rows = 0;
	#standing: Timer | undefined;
	/** The fewest rows blank at a time since `#standing` runs. */
	#standingRows = 0;

	/** `grown` hears that more rows are trimmed though no frame came. */
	constructor(grown: () => void) {
		this.#grown = grown;
	}

	/** The rows trimmed: never one that the last frame followed shows something in. */
	get rows(): number {
		return this.#rows;
	}

	/** Follows a live frame that could give up its last `blankRows` rows. */
	follow(blankRows: number, frame: FollowedFrame): void {
		const previous = this.#frame;
		this.#frame = {
			columns: frame.columns,
			rows: frame.rows,
			scrollbackRows: frame.scrollbackRows,
		};
		this.#blankRows = blankRows;
		if (previous?.columns !== frame.columns || previous.rows !== frame.rows) {
			this.#rows = blankRows;
			this.#stopWaiting();
			return;
		}
		const pushed = previous.scrollbackRows !== frame.scrollbackRows;
		this.#rows = pushed ? 0 : Math.min(this.#rows, blankRows);
		this.#wait(pushed);
	}

	/** Trims all that the next frame leaves blank at once: nobody saw the frame before it. */
	restart(): void {
		this.#frame = undefined;
	}

	dispose(): void {
		this.#stopWaiting();
	}

	#wait(anew: boolean): void {
		if (this.#blankRows === this.#rows) {
			this.#stopWaiting();
			return;
		}
		if (anew || this.#standing === undefined) {
			this.#stopWaiting();
			this.#standingRows = this.#blankRows;
			this.#standing = globalThis.setTimeout(
				() => this.#grow(this.#standingRows),
				STANDING_MILLISECONDS,
			);
		} else {
			this.#standingRows = Math.min(this.#standingRows, this.#blankRows);
		}
		globalThis.clearTimeout(this.#quiet);
		this.#quiet = globalThis.setTimeout(() => this.#grow(this.#blankRows), QUIET_MILLISECONDS);
	}

	#grow(rows: number): void {
		this.#rows = rows;
		this.#wait(true);
		this.#grown();
	}

	#stopWaiting(): void {
		globalThis.clearTimeout(this.#quiet);
		globalThis.clearTimeout(this.#standing);
		this.#quiet = undefined;
		this.#standing = undefined;
	}
}
