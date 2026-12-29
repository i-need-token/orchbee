import type { TerminalGeometry } from '@orchbee/terminal-protocol';

type TerminalSize = Pick<TerminalGeometry, 'columns' | 'rows'>;

/** How long a program may take to draw itself for another size, after which none is waited for. */
const REDRAW_MS = 300;
/** How long its picture then stands still: a program clears its screen before it draws it again. */
const STILL_MS = 40;

/**
 * Waits for the picture that what runs in a terminal draws for this surface's size. A terminal that
 * comes with another size first shows its old screen in the new one, cut and wrapped, until its
 * program has heard of the size, cleared that and drawn its screen again.
 */
export class TerminalRedraw {
	#cameWith: TerminalSize | undefined;
	#lastRevision: string | undefined;
	#over = false;
	readonly #report: () => void;
	#resized = false;
	#still: ReturnType<typeof setTimeout> | undefined;
	#timeout: ReturnType<typeof setTimeout> | undefined;

	/** `report` hears once that the picture is there, or that none is to be waited for. */
	constructor(report: () => void) {
		this.#report = report;
	}

	/** Takes the terminal's size, first the one it came with. */
	observeSize({ columns, rows }: TerminalSize): void {
		this.#cameWith ??= { columns, rows };
		if (columns !== this.#cameWith.columns || rows !== this.#cameWith.rows) this.#resized = true;
	}

	/** Takes the revision of a painted picture that has this surface's size. */
	observePicture(revision: string): void {
		if (this.#over || revision === this.#lastRevision) return;
		const isFirst = this.#lastRevision === undefined;
		this.#lastRevision = revision;
		if (!isFirst) {
			clearTimeout(this.#still);
			this.#still = setTimeout(() => this.end(), STILL_MS);
		} else if (this.#resized) {
			this.#timeout = setTimeout(() => this.end(), REDRAW_MS);
		} else {
			this.end();
		}
	}

	/** Waits no longer, as where this surface cannot give the terminal its size. */
	end(): void {
		if (this.#over) return;
		this.dispose();
		this.#report();
	}

	dispose(): void {
		this.#over = true;
		clearTimeout(this.#still);
		clearTimeout(this.#timeout);
	}
}
